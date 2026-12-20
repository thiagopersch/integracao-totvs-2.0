import { withSpan } from "@/lib/tracing";
import { anthropicToolCall } from "./anthropic";
import { openaiToolCall } from "./openai";
import { geminiToolCall } from "./gemini";
import { withFallback } from "./fallback";
import type { AiAgentTools, AiChatMessage, AiClientConfig, AiDeltaHandler, AiToolCallResult, AiToolDefinition } from "./types";

/** Provider-agnostic tool call — the provider/model/key/timeout come from AiSettings
 *  (/admin/settings?tab=ia). Gives up after `timeoutSeconds` with a message instead of a gateway timeout. */
export async function runAiToolCall(
  config: AiClientConfig,
  system: string,
  messages: AiChatMessage[],
  tool: AiToolDefinition,
  /** When given, the provider streams and reports the tool-call JSON as it is generated. */
  onDelta?: AiDeltaHandler,
  /** Lets the model search before calling `tool`; the timeout covers the whole loop. */
  agent?: AiAgentTools
): Promise<AiToolCallResult> {
  const signal = AbortSignal.timeout(config.timeoutSeconds * 1000);
  let streamed = false;
  const forward: AiDeltaHandler | undefined =
    onDelta &&
    ((fragment) => {
      streamed = true;
      onDelta(fragment);
    });
  try {
    return await withFallback(
      config,
      signal,
      (route, routeSignal) =>
        withSpan(`ai ${route.provider}`, { integration: "AI", "ai.provider": route.provider, "ai.model": route.model }, () => {
          switch (route.provider) {
            case "OPENAI":
              return openaiToolCall(route, system, messages, tool, routeSignal, forward, agent);
            case "GEMINI":
              return geminiToolCall(route, system, messages, tool, routeSignal, forward, agent);
            default:
              return anthropicToolCall(route, system, messages, tool, routeSignal, forward, agent);
          }
        }),
      () => !streamed
    );
  } catch (error) {
    // Each SDK wraps the abort differently; the signal is the one reliable witness.
    if (signal.aborted) {
      throw new Error(
        `A IA não respondeu em ${config.timeoutSeconds} s — peça menos registros por vez ou aumente o tempo limite em Configurações > Assistente IA`
      );
    }
    throw error;
  }
}

export * from "./types";
