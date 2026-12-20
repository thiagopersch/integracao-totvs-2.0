import { withSpan } from "@/lib/tracing";
import { anthropicClient, geminiClient, openaiClient } from "./clients";
import { withFallback } from "./fallback";
import type { AiClientConfig } from "./types";

const MAX_TOKENS = 4000;

async function call(config: AiClientConfig, data: string, mime: string, system: string, note: string, signal: AbortSignal): Promise<string> {
  if (config.provider === "OPENAI") {
    const response = await openaiClient(config).chat.completions.create(
      {
        model: config.model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: [{ type: "text", text: note }, { type: "image_url", image_url: { url: `data:${mime};base64,${data}` } }] },
        ],
      },
      { signal },
    );
    return response.choices[0]?.message.content ?? "";
  }
  if (config.provider === "GEMINI") {
    const response = await geminiClient(config).models.generateContent({
      model: config.model,
      contents: [{ role: "user", parts: [{ inlineData: { mimeType: mime, data } }, { text: note }] }],
      config: { abortSignal: signal, systemInstruction: system },
    });
    return response.text ?? "";
  }
  const response = await anthropicClient(config).messages.create(
    {
      model: config.model,
      max_tokens: MAX_TOKENS,
      system,
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: mime as "image/png" | "image/jpeg" | "image/webp" | "image/gif", data } },
            { type: "text", text: note },
          ],
        },
      ],
    },
    { signal },
  );
  return response.content.map((block) => (block.type === "text" ? block.text : "")).join("");
}

/** Text description of one image, with the provider/model/key of the AI settings. */
export async function describeImage(config: AiClientConfig, bytes: Buffer, mime: string, system: string, note: string): Promise<string> {
  const signal = AbortSignal.timeout(config.timeoutSeconds * 1000);
  try {
    const text = await withFallback(config, signal, (route, routeSignal) =>
      withSpan(`ai ${route.provider} vision`, { integration: "AI", "ai.provider": route.provider, "ai.model": route.model }, () =>
        call(route, bytes.toString("base64"), mime, system, note, routeSignal),
      ),
    );
    return text.trim();
  } catch (error) {
    if (signal.aborted) throw new Error(`A IA não respondeu em ${config.timeoutSeconds} s ao transcrever uma imagem`);
    throw error;
  }
}
