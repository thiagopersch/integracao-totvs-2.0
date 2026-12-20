import type Anthropic from "@anthropic-ai/sdk";
import { isAllowedHost } from "@/lib/data-sources/web-hosts";
import type { ReferencedSource } from "@/lib/data-sources/prompt";
import { withSpan } from "@/lib/tracing";
import { getInstructionBlock } from "./instruction-registry";
import { renderPlaceholders } from "./instructions";
import { anthropicClient, geminiClient, openaiClient } from "./clients";
import { withFallback } from "./fallback";
import type { AiClientConfig } from "./types";

/**
 * Searches the sites of the data sources that refuse downloads with the provider's own web search,
 * using the organization's model and key. Nothing here fetches those sites: the provider does.
 * Anything not backed by a page of `hosts` is discarded, so model memory never passes as documentation.
 */

export interface WebSearchResult {
  text: string;
  sources: ReferencedSource[];
}

/** What the model answers when nothing matches (the `{{notFound}}` of the block `web_search.system`). */
export const NOT_FOUND = "NADA_ENCONTRADO";
const MAX_TIMEOUT_SECONDS = 60;
const MAX_TEXT_CHARS = 6_000;
const MAX_SOURCES = 5;
const MAX_SEARCHES = 2;
/** Anthropic may pause a long server-side search and ask for the turn to be resumed. */
const MAX_TURNS = 3;

/** Instructions of the search call: the organization's (AI tab) or, when none is given, the default block. */
export const defaultWebSearchInstructions = () => renderPlaceholders(getInstructionBlock("web_search.system")?.content ?? "", { notFound: NOT_FOUND });

const EMPTY: WebSearchResult = { text: "", sources: [] };

function toResult(text: string, found: ReferencedSource[]): WebSearchResult {
  const sources = [...new Map(found.map((s) => [s.link, s])).values()].slice(0, MAX_SOURCES);
  const body = text.trim();
  if (!sources.length || !body || body.startsWith(NOT_FOUND)) return EMPTY;
  return { text: body.slice(0, MAX_TEXT_CHARS), sources };
}

/** Citation of a page on one of the searched sites, or nothing. */
function citation(url: string, title: string | null | undefined, hosts: string[]): ReferencedSource[] {
  try {
    return isAllowedHost(new URL(url).hostname, hosts) ? [{ title: title || url, link: url }] : [];
  } catch {
    return [];
  }
}

async function anthropicSearch(config: AiClientConfig, query: string, hosts: string[], signal: AbortSignal, instructions: string) {
  const client = anthropicClient(config);
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: query }];
  const content: Anthropic.Beta.BetaContentBlock[] = [];

  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    const response = await client.beta.messages.create(
      {
        model: config.model,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: instructions,
        messages,
        // The basic variant: available on every model the settings field accepts.
        tools: [{ type: "web_search_20250305", name: "web_search", max_uses: MAX_SEARCHES, allowed_domains: hosts }],
      },
      { signal }
    );
    if (response.stop_reason === "refusal") throw new Error("O modelo recusou a busca");
    content.push(...response.content);
    if (response.stop_reason !== "pause_turn") break;
    messages.push({ role: "assistant", content: response.content });
  }

  // A failed search still answers 200: the result block carries an error object instead of a list.
  let failure = "";
  const cited: ReferencedSource[] = [];
  const results: ReferencedSource[] = [];
  let text = "";
  for (const block of content) {
    if (block.type === "web_search_tool_result") {
      if (Array.isArray(block.content)) results.push(...block.content.flatMap((r) => citation(r.url, r.title, hosts)));
      else failure = block.content.error_code;
    } else if (block.type === "text") {
      text += block.text;
      for (const c of block.citations ?? []) {
        if (c.type === "web_search_result_location") cited.push(...citation(c.url, c.title, hosts));
      }
    }
  }
  if (failure && !results.length) throw new Error(`A busca da Anthropic falhou (${failure})`);
  return toResult(text, cited.length ? cited : results);
}

async function openaiSearch(config: AiClientConfig, query: string, hosts: string[], signal: AbortSignal, instructions: string) {
  const client = openaiClient(config);
  const response = await client.responses.create(
    {
      model: config.model,
      instructions,
      input: query,
      tools: [{ type: "web_search", filters: { allowed_domains: hosts } }],
      tool_choice: "required",
    },
    { signal }
  );
  const sources = response.output.flatMap((item) =>
    item.type !== "message"
      ? []
      : item.content.flatMap((part) =>
          part.type !== "output_text"
            ? []
            : part.annotations.flatMap((a) => (a.type === "url_citation" ? citation(a.url, a.title, hosts) : []))
        )
  );
  return toResult(response.output_text, sources);
}

async function geminiSearch(config: AiClientConfig, query: string, hosts: string[], signal: AbortSignal, instructions: string) {
  const ai = geminiClient(config);
  const response = await ai.models.generateContent({
    model: config.model,
    // The Gemini API has no domain filter: ask for it here and check the grounding below.
    contents: `${query}\n\nPesquise apenas em: ${hosts.map((h) => `site:${h}`).join(" OR ")}`,
    config: { abortSignal: signal, systemInstruction: instructions, tools: [{ googleSearch: {} }] },
  });
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  // `uri` is a Google redirect; the page's domain comes in `domain` or `title`.
  const sources = chunks.flatMap(({ web }) => {
    const host = web?.domain || web?.title || "";
    return web?.uri && isAllowedHost(host, hosts) ? [{ title: web.title || host, link: web.uri }] : [];
  });
  return toResult(response.text ?? "", sources);
}

export async function searchWeb(
  config: AiClientConfig,
  query: string,
  hosts: string[],
  instructions: string = defaultWebSearchInstructions()
): Promise<WebSearchResult> {
  if (!hosts.length || !query.trim()) return EMPTY;
  const signal = AbortSignal.timeout(Math.min(config.timeoutSeconds, MAX_TIMEOUT_SECONDS) * 1000);
  return withFallback(config, signal, (route, routeSignal) => {
    const search = route.provider === "OPENAI" ? openaiSearch : route.provider === "GEMINI" ? geminiSearch : anthropicSearch;
    return withSpan(`ai web search ${route.provider}`, { integration: "AI", "ai.provider": route.provider, "ai.model": route.model }, () =>
      search(route, query, hosts, routeSignal, instructions)
    );
  });
}
