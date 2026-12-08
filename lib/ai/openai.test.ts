import { describe, expect, it, vi } from "vitest"

const requests: { messages: { role: string; content?: string }[]; tool_choice: unknown }[] = []
const call = (name: string) => ({ id: name, type: "function", function: { name, arguments: "{}" } })
let answerAt = 2

vi.mock("openai", () => {
  class OpenAI {
    chat = {
      completions: {
        stream: (request: (typeof requests)[number]) => {
          requests.push({ ...request, messages: [...request.messages] })
          const name = requests.length >= answerAt ? "answer" : "search"
          return {
            on: () => {},
            finalChatCompletion: async () => ({ choices: [{ message: { content: null, tool_calls: [call(name)] } }] }),
          }
        },
      },
    }
  }
  return { default: OpenAI }
})

const { openaiToolCall } = await import("./openai")
const config = { provider: "OPENAI" as const, model: "m", apiKey: "k", timeoutSeconds: 10 }
const tool = (name: string) => ({ name, description: "d", parameters: { type: "object", properties: {} } })

describe("openai search loop", () => {
  it("feeds the search result back and returns the answer", async () => {
    const execute = vi.fn(async () => "achado")
    const result = await openaiToolCall(config, "s", [{ role: "user", content: "x" }], tool("answer"), undefined, undefined, {
      tools: [tool("search")],
      execute,
    })
    expect(result.toolInput).toEqual({})
    expect(execute).toHaveBeenCalledWith("search", {})
    expect(requests[1].messages.at(-1)).toMatchObject({ role: "tool", content: "achado" })
  })

  it("forces the answer on the last turn", async () => {
    requests.length = 0
    answerAt = 99
    await openaiToolCall(config, "s", [{ role: "user", content: "x" }], tool("answer"), undefined, undefined, {
      tools: [tool("search")],
      execute: async () => "",
    })
    expect(requests).toHaveLength(5)
    expect(requests[4].tool_choice).toEqual({ type: "function", function: { name: "answer" } })
  })
})
