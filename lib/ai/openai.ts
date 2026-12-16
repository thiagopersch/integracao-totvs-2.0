import OpenAI from "openai";
import {
  AI_MAX_STEPS,
  type AiAgentTools,
  type AiChatMessage,
  type AiClientConfig,
  type AiDeltaHandler,
  type AiToolCallResult,
  type AiToolDefinition,
} from "./types";
import { openaiClient } from "./clients";
import { unavailableError } from "./fallback";

/** OpenAI Chat Completions with strict functions (search tools first when `agent` is given). */
export async function openaiToolCall(
  config: AiClientConfig,
  system: string,
  messages: AiChatMessage[],
  tool: AiToolDefinition,
  signal?: AbortSignal,
  onDelta?: AiDeltaHandler,
  agent?: AiAgentTools
): Promise<AiToolCallResult> {
  const client = openaiClient(config);
  try {
    const tools = [...(agent?.tools ?? []), tool].map((t) => ({
      type: "function" as const,
      function: { name: t.name, description: t.description, parameters: t.parameters, strict: true },
    }));
    const history: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [{ role: "system", content: system }, ...messages];

    for (let step = 1; ; step++) {
      // Streamed so the function arguments reach the UI as they are written.
      const stream = client.chat.completions.stream({
        model: config.model,
        messages: history,
        tools,
        // The last turn has to be the answer.
        tool_choice: agent && step >= AI_MAX_STEPS ? { type: "function", function: { name: tool.name } } : "auto",
      }, { signal });
      if (onDelta) stream.on("tool_calls.function.arguments.delta", (event) => event.name === tool.name && onDelta(event.arguments_delta));
      const response = await stream.finalChatCompletion();
      const choice = response.choices[0];
      if (!choice) throw new Error("A OpenAI não retornou resposta");
      if (choice.finish_reason === "length") {
        throw new Error("A resposta da IA foi interrompida (limite de tokens). Tente pedir menos registros por vez.");
      }
      if (choice.message.refusal) throw new Error(`O modelo recusou a solicitação: ${choice.message.refusal}`);

      const calls = (choice.message.tool_calls ?? []).filter((c) => c.type === "function");
      const parse = (args: string) => {
        try {
          return JSON.parse(args) as unknown;
        } catch {
          throw new Error("A IA retornou dados inválidos — tente novamente");
        }
      };
      const answer = calls.find((c) => c.function.name === tool.name);
      if (answer || !agent || !calls.length || step >= AI_MAX_STEPS) {
        return { toolInput: answer ? parse(answer.function.arguments) : null, text: (choice.message.content ?? "").trim() };
      }

      history.push({
        role: "assistant",
        content: choice.message.content,
        tool_calls: calls.map((c) => ({ id: c.id, type: "function", function: { name: c.function.name, arguments: c.function.arguments } })),
      });
      const results = await Promise.all(
        calls.map(async (c) => ({
          role: "tool" as const,
          tool_call_id: c.id,
          content: await agent.execute(c.function.name, parse(c.function.arguments)),
        }))
      );
      history.push(...results);
    }
  } catch (error) {
    if (error instanceof OpenAI.APIUserAbortError) throw error;
    const unavailable = unavailableError("OPENAI", error);
    if (unavailable) throw unavailable;
    if (error instanceof OpenAI.AuthenticationError) throw new Error("Chave de API da OpenAI inválida");
    if (error instanceof OpenAI.NotFoundError) throw new Error(`Modelo "${config.model}" não encontrado na OpenAI`);
    if (error instanceof OpenAI.APIError) throw new Error(`Erro na API da OpenAI (${error.status ?? "rede"}): ${error.message}`);
    throw error;
  }
}
