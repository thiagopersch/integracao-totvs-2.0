import { ApiError, FinishReason, FunctionCallingConfigMode, GoogleGenAI, type Content } from "@google/genai"
import {
  AI_MAX_STEPS,
  type AiAgentTools,
  type AiChatMessage,
  type AiClientConfig,
  type AiDeltaHandler,
  type AiToolCallResult,
  type AiToolDefinition,
} from "./types"

/** Google Gemini with functions declared from the same JSON Schema used by the other providers.
 *  Function calling runs in ANY mode (Gemini supports forcing it), so the answer is always a call. */
export async function geminiToolCall(
  config: AiClientConfig,
  system: string,
  messages: AiChatMessage[],
  tool: AiToolDefinition,
  signal?: AbortSignal,
  onDelta?: AiDeltaHandler,
  agent?: AiAgentTools
): Promise<AiToolCallResult> {
  const ai = new GoogleGenAI({ apiKey: config.apiKey })
  try {
    const declarations = [...(agent?.tools ?? []), tool].map((t) => ({
      name: t.name,
      description: t.description,
      parametersJsonSchema: t.parameters,
    }))
    const contents: Content[] = messages.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }))

    for (let step = 1; ; step++) {
      const lastStep = !agent || step >= AI_MAX_STEPS
      const response = await ai.models.generateContent({
        model: config.model,
        // A copy: the history grows between turns.
        contents: [...contents],
        config: {
          abortSignal: signal,
          systemInstruction: system,
          tools: [{ functionDeclarations: declarations }],
          toolConfig: {
            functionCallingConfig: {
              mode: FunctionCallingConfigMode.ANY,
              allowedFunctionNames: lastStep ? [tool.name] : declarations.map((d) => d.name),
            },
          },
        },
      })

      if (response.promptFeedback?.blockReason) {
        throw new Error(`O Gemini bloqueou a solicitação (${response.promptFeedback.blockReason}). Reformule o pedido.`)
      }
      const finishReason = response.candidates?.[0]?.finishReason
      if (finishReason === FinishReason.SAFETY) throw new Error("O Gemini recusou a solicitação. Reformule o pedido.")
      if (finishReason === FinishReason.MAX_TOKENS) {
        throw new Error("A resposta da IA foi interrompida (limite de tokens). Tente pedir menos registros por vez.")
      }

      const calls = response.functionCalls ?? []
      const call = calls.find((c) => c.name === tool.name)
      if (call || lastStep || !calls.length) {
        // Gemini returns function-call arguments in one piece (no partial JSON to stream).
        if (onDelta && call?.args) onDelta(JSON.stringify(call.args))
        // `.text` concatenates text parts only; read it only when there's no call (avoids SDK warnings on mixed parts).
        return { toolInput: call?.args ?? null, text: call ? "" : (response.text ?? "").trim() }
      }

      const results = await Promise.all(
        calls.map(async (c) => ({
          functionResponse: { id: c.id, name: c.name, response: { result: await agent.execute(c.name ?? "", c.args) } },
        }))
      )
      // The model turn goes back untouched (thinking models require their signatures).
      const turn = response.candidates?.[0]?.content ?? { role: "model", parts: calls.map((c) => ({ functionCall: c })) }
      contents.push(turn, { role: "user", parts: results })
    }
  } catch (error) {
    // `name` check too: bundlers can load two copies of the SDK, breaking `instanceof`.
    if (error instanceof ApiError || (error instanceof Error && error.name === "ApiError" && "status" in error)) {
      const status = (error as ApiError).status
      if (status === 400 && /api key/i.test(error.message)) throw new Error("Chave de API do Gemini inválida")
      if (status === 401 || status === 403) throw new Error("Chave de API do Gemini inválida ou sem permissão")
      if (status === 404) throw new Error(`Modelo "${config.model}" não encontrado no Gemini`)
      if (status === 429) throw new Error("Limite de uso da API do Gemini atingido — tente novamente em instantes")
      throw new Error(`Erro na API do Gemini (${status}): ${error.message}`)
    }
    if (error instanceof TypeError && /fetch/i.test(error.message)) {
      throw new Error("Erro na API do Gemini (rede): não foi possível conectar")
    }
    throw error
  }
}
