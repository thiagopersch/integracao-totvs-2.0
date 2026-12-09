import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ anthropic: vi.fn(), openai: vi.fn(), gemini: vi.fn() }))

vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    beta = { messages: { create: mocks.anthropic } }
  },
}))
vi.mock("openai", () => ({
  default: class {
    responses = { create: mocks.openai }
  },
}))
vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { generateContent: mocks.gemini }
  },
}))
vi.mock("@/lib/tracing", () => ({ withSpan: (_name: string, _attrs: unknown, run: () => unknown) => run() }))

const { searchWeb } = await import("./web-search")

const config = { provider: "ANTHROPIC" as const, model: "m", apiKey: "k", timeoutSeconds: 30 }
const hosts = ["tdn.totvs.com"]
const page = "https://tdn.totvs.com/display/public/LRM/TBC"

describe("searchWeb", () => {
  beforeEach(() => vi.resetAllMocks())

  it("não chama o provedor sem sites cadastrados", async () => {
    expect(await searchWeb(config, "ReadView", [])).toEqual({ text: "", sources: [] })
    expect(mocks.anthropic).not.toHaveBeenCalled()
  })

  it("Anthropic: restringe o domínio, retoma pause_turn e devolve as citações", async () => {
    mocks.anthropic.mockResolvedValueOnce({ stop_reason: "pause_turn", content: [] }).mockResolvedValueOnce({
      stop_reason: "end_turn",
      content: [
        { type: "web_search_tool_result", content: [{ url: page, title: "TBC" }] },
        {
          type: "text",
          text: "Use ReadView.",
          citations: [{ type: "web_search_result_location", url: page, title: "TBC" }],
        },
      ],
    })

    expect(await searchWeb(config, "ReadView", hosts)).toEqual({
      text: "Use ReadView.",
      sources: [{ title: "TBC", link: page }],
    })
    expect(mocks.anthropic).toHaveBeenCalledTimes(2)
    expect(mocks.anthropic.mock.calls[0][0].tools[0].allowed_domains).toEqual(hosts)
  })

  it("descarta resposta sem página dos sites pesquisados", async () => {
    mocks.anthropic.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: "De memória." }] })
    expect(await searchWeb(config, "ReadView", hosts)).toEqual({ text: "", sources: [] })
  })

  it("Anthropic: erro da busca vira exceção", async () => {
    mocks.anthropic.mockResolvedValue({
      stop_reason: "end_turn",
      content: [
        {
          type: "web_search_tool_result",
          content: { type: "web_search_tool_result_error", error_code: "unavailable" },
        },
      ],
    })
    await expect(searchWeb(config, "ReadView", hosts)).rejects.toThrow("unavailable")
  })

  it("OpenAI: usa o filtro de domínio e as citações", async () => {
    mocks.openai.mockResolvedValue({
      output_text: "Use ReadView.",
      output: [
        { type: "web_search_call" },
        {
          type: "message",
          content: [{ type: "output_text", annotations: [{ type: "url_citation", url: page, title: "TBC" }] }],
        },
      ],
    })

    const result = await searchWeb({ ...config, provider: "OPENAI" }, "ReadView", hosts)
    expect(result.sources).toEqual([{ title: "TBC", link: page }])
    expect(mocks.openai.mock.calls[0][0].tools[0].filters).toEqual({ allowed_domains: hosts })
  })

  it("Gemini: aceita só fontes do domínio", async () => {
    const chunk = (domain: string) => ({ web: { uri: `https://redirect.example/${domain}`, title: domain } })
    mocks.gemini.mockResolvedValue({
      text: "Use ReadView.",
      candidates: [{ groundingMetadata: { groundingChunks: [chunk("tdn.totvs.com"), chunk("outro.com")] } }],
    })

    const result = await searchWeb({ ...config, provider: "GEMINI" }, "ReadView", hosts)
    expect(result.sources).toEqual([{ title: "tdn.totvs.com", link: "https://redirect.example/tdn.totvs.com" }])
  })
})
