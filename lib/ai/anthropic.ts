import Anthropic from "@anthropic-ai/sdk";
import {
  AI_LAST_SEARCH_NOTE,
  AI_MAX_STEPS,
  type AiAgentTools,
  type AiChatMessage,
  type AiClientConfig,
  type AiDeltaHandler,
  type AiToolCallResult,
  type AiToolDefinition,
} from "./types";
import { anthropicClient } from "./clients";
import { unavailableError } from "./fallback";

/**
 * Claude via the Messages API with strict tools (search tools first when `agent` is given). `tool_choice` stays "auto" (forcing a tool is
 * rejected by current models) — the system prompt tells the model when to call it. Server-side
 * refusal fallbacks are opted into with the "default" mode (a no-op on models without fallbacks).
 */
export async function anthropicToolCall(
  config: AiClientConfig,
  system: string,
  messages: AiChatMessage[],
  tool: AiToolDefinition,
  signal?: AbortSignal,
  onDelta?: AiDeltaHandler,
  agent?: AiAgentTools
): Promise<AiToolCallResult> {
  const client = anthropicClient(config);
  try {
    const tools = [...(agent?.tools ?? []), tool].map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.parameters as Anthropic.Beta.BetaTool.InputSchema,
      strict: true,
    }));
    const history: Anthropic.Beta.BetaMessageParam[] = [...messages];

    for (let step = 1; ; step++) {
      // Streamed so the tool input reaches the UI as it is written (input_json_delta events).
      const stream = client.beta.messages.stream({
        model: config.model,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system,
        messages: history,
        tools,
        tool_choice: { type: "auto" },
      }, { signal });
      if (onDelta) {
        // Only the answer tool is shown while it is written, never the search arguments.
        let writing = "";
        stream.on("streamEvent", (event) => {
          if (event.type === "content_block_start") writing = event.content_block.type === "tool_use" ? event.content_block.name : "";
          else if (event.type === "content_block_delta" && event.delta.type === "input_json_delta" && writing === tool.name) {
            onDelta(event.delta.partial_json);
          }
        });
      }
      const response = await stream.finalMessage();

      if (response.stop_reason === "refusal") {
        throw new Error("O modelo recusou a solicitação. Reformule o pedido.");
      }
      if (response.stop_reason === "max_tokens") {
        throw new Error("A resposta da IA foi interrompida (limite de tokens). Tente pedir menos registros por vez.");
      }

      let toolInput: unknown | null = null;
      const texts: string[] = [];
      const searches: Anthropic.Beta.BetaToolUseBlock[] = [];
      for (const block of response.content) {
        if (block.type === "text") texts.push(block.text);
        else if (block.type !== "tool_use") continue;
        else if (block.name === tool.name) toolInput = block.input;
        else searches.push(block);
      }
      if (toolInput !== null || !agent || !searches.length || step >= AI_MAX_STEPS) {
        return { toolInput, text: texts.join("\n").trim() };
      }

      const results: Anthropic.Beta.BetaContentBlockParam[] = await Promise.all(
        searches.map(async (call) => ({
          type: "tool_result" as const,
          tool_use_id: call.id,
          content: await agent.execute(call.name, call.input),
        }))
      );
      if (step === AI_MAX_STEPS - 1) results.push({ type: "text", text: AI_LAST_SEARCH_NOTE });
      history.push({ role: "assistant", content: response.content }, { role: "user", content: results });
    }
  } catch (error) {
    if (error instanceof Anthropic.APIUserAbortError) throw error;
    const unavailable = unavailableError("ANTHROPIC", error);
    if (unavailable) throw unavailable;
    if (error instanceof Anthropic.AuthenticationError) throw new Error("Chave de API da Anthropic inválida");
    if (error instanceof Anthropic.NotFoundError) throw new Error(`Modelo "${config.model}" não encontrado na Anthropic`);
    if (error instanceof Anthropic.BadRequestError) throw new Error(`Requisição recusada pela Anthropic: ${error.message}`);
    if (error instanceof Anthropic.APIError) throw new Error(`Erro na API da Anthropic (${error.status ?? "rede"}): ${error.message}`);
    throw error;
  }
}
