import { runAiToolCall } from "./index";
import type { AiClientConfig } from "./types";

/** Provider errors can echo (part of) a key: nothing that looks like one is ever stored or shown. */
const KEY_LIKE = /\b(?:sk-[A-Za-z0-9_-]{6,}|AIza[A-Za-z0-9_-]{10,}|[A-Za-z0-9_-]{32,})\b/g;

export function redactKeys(message: string, ...secrets: (string | undefined)[]): string {
  let out = message;
  for (const secret of secrets) if (secret && secret.length >= 6) out = out.split(secret).join("***");
  return out.replace(KEY_LIKE, "***");
}

/** One round-trip on one route (no backups): a backup only helps if it works by itself. */
export async function testAiRoute(config: AiClientConfig): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const result = await runAiToolCall(
      { ...config, fallbacks: undefined },
      "Você é um verificador de conexão. Chame a ferramenta ping com ok=true.",
      [{ role: "user", content: "Teste de conexão." }],
      {
        name: "ping",
        description: "Confirma que a conexão funciona.",
        parameters: {
          type: "object",
          properties: { ok: { type: "boolean" } },
          required: ["ok"],
          additionalProperties: false,
        },
      }
    );
    if (!result.toolInput && !result.text) return { ok: false, error: "O modelo respondeu vazio" };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: redactKeys((error as Error).message, config.apiKey) };
  }
}
