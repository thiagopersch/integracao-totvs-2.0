/** Mirrors the Prisma enum (plain union so client components can import it). */
export type AiProviderId = "ANTHROPIC" | "OPENAI" | "GEMINI";

export const AI_PROVIDER_LABELS: Record<AiProviderId, string> = {
  ANTHROPIC: "Anthropic (Claude)",
  OPENAI: "OpenAI",
  GEMINI: "Google (Gemini)",
};

/** Suggested models per provider — the field is free text, any model the account can use works. */
export const AI_MODEL_SUGGESTIONS: Record<AiProviderId, string[]> = {
  ANTHROPIC: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"],
  OPENAI: ["gpt-5", "gpt-5-mini", "gpt-4.1"],
  GEMINI: ["gemini-2.5-flash", "gemini-2.5-pro"],
};

export const AI_DEFAULT_MODEL: Record<AiProviderId, string> = {
  ANTHROPIC: "claude-opus-5-5",
  OPENAI: "gpt-5",
  GEMINI: "gemini-2.5-flash",
};

export interface AiChatMessage {
  role: "user" | "assistant";
  content: string;
}

/** One function the model may call; `parameters` is a JSON Schema written for strict mode on both
 *  providers (every property required, nullable via `type: [..., "null"]`, no additional properties). */
export interface AiToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

/** Receives each new fragment of the tool-call JSON as the model writes it (token-by-token UI). */
export type AiDeltaHandler = (jsonFragment: string) => void;

export interface AiToolCallResult {
  /** Parsed arguments of the tool call — null when the model answered in text only. */
  toolInput: unknown | null;
  text: string;
}

/** How long a call may wait for the provider (Configurações > Assistente IA). The max stays 20 s under
 *  the `maxDuration` (300, Vercel Hobby) of app/api/ai-assistant/propose/route.ts, leaving time to load
 *  the catalogs and answer before the platform cuts the request — change both together. */
export const AI_TIMEOUT_MIN_SECONDS = 10;
export const AI_TIMEOUT_MAX_SECONDS = 280;
export const AI_TIMEOUT_DEFAULT_SECONDS = 120;

/** Read tools the model may call before the final one: each result goes back to it for another turn. */
export interface AiAgentTools {
  tools: AiToolDefinition[];
  /** Returns the text handed back to the model — failures included, so it never throws. */
  execute: (name: string, input: unknown) => Promise<string>;
}

/** Model turns per message; the last one is reserved for the answer. */
export const AI_MAX_STEPS = 5;
export const AI_LAST_SEARCH_NOTE = "[Limite de buscas atingido: responda agora com o que já tem.]";

/** Who answers one attempt: a provider, its model and its key. */
export interface AiRoute {
  provider: AiProviderId;
  model: string;
  apiKey: string;
  /** Total attempts on this route when the provider is overloaded; defaults to AI_RETRY_DEFAULT. */
  retryAttempts?: number;
  /** Seconds this route alone may take; once over, the next route is tried. Unset = only the chain limit. */
  routeTimeoutSeconds?: number;
}

export interface AiClientConfig extends AiRoute {
  /** Limit of the whole chain: every route together (capped at AI_TIMEOUT_MAX_SECONDS). */
  timeoutSeconds: number;
  /** Tried in order when the routes before them stay unavailable (lib/ai/fallback.ts). */
  fallbacks?: AiRoute[];
}

export const AI_RETRY_DEFAULT = 3;
export const AI_RETRY_MAX = 5;
