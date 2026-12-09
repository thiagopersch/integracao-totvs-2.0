import { getKnowledgePages, getWebSearchHosts } from "@/queries/data-source-knowledge";
import { retrieveSnippets } from "@/lib/data-sources/retrieve";
import { buildDocumentationBlock, referencedSources, type ReferencedSource } from "@/lib/data-sources/prompt";
import { searchWeb, type WebSearchResult } from "@/lib/ai/web-search";
import type { AiClientConfig } from "@/lib/ai/types";

export interface DocumentationContext {
  /** `<documentacao_referencia>` block, or "" when nothing relevant was found. */
  block: string;
  sources: ReferencedSource[];
  /** Set when the web search failed, so the answer can say part of the documentation was unavailable. */
  warning?: string;
}

export interface WebAccess {
  config: AiClientConfig;
  /** What to search on the web, when it differs from the local query (e.g. to leave SQL text out). */
  query?: string;
}

async function storedSnippets(organizationId: string, queryText: string) {
  try {
    return retrieveSnippets(await getKnowledgePages(organizationId), queryText);
  } catch (error) {
    console.error("[data-sources] knowledge retrieval failed:", (error as Error).message);
    return [];
  }
}

async function fromWeb(organizationId: string, query: string, web: WebAccess): Promise<WebSearchResult & { warning?: string }> {
  try {
    return await searchWeb(web.config, query, await getWebSearchHosts(organizationId));
  } catch (error) {
    console.error("[data-sources] web search failed:", (error as Error).message);
    return { text: "", sources: [], warning: "A busca na web dos sites cadastrados está indisponível no momento." };
  }
}

/**
 * Documentation excerpts relevant to `queryText`, ready to append to an AI prompt: the stored pages,
 * plus a web search of the sites that refuse downloads when `web` is given. Never throws: the
 * knowledge base is an enhancement, so a read or search failure must not break the assistant.
 */
export const dataSourceKnowledgeService = {
  async retrieve(organizationId: string, queryText: string, web?: WebAccess): Promise<DocumentationContext> {
    const [snippets, found] = await Promise.all([
      storedSnippets(organizationId, queryText),
      web ? fromWeb(organizationId, web.query ?? queryText, web) : undefined,
    ]);
    const stored = referencedSources(snippets);
    const links = new Set(stored.map((s) => s.link));
    return {
      block: buildDocumentationBlock(snippets, found),
      sources: [...stored, ...(found?.sources.filter((s) => !links.has(s.link)) ?? [])],
      ...(found?.warning ? { warning: found.warning } : {}),
    };
  },
};
