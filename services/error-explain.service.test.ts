import { describe, expect, it, vi } from "vitest"

const call = vi.fn()
vi.mock("@/lib/ai", () => ({ runAiToolCall: (...args: unknown[]) => call(...args) }))
vi.mock("@/services/ai-settings.service", () => ({ aiSettingsService: { getClientConfig: async () => ({}) } }))

import { errorExplainService } from "./error-explain.service"

describe("errorExplainService", () => {
  it("masks personal data before sending and keeps only text answers", async () => {
    call.mockResolvedValue({ toolInput: { summary: "Falhou.", causes: ["a", 1], actions: null } })
    const result = await errorExplainService.explain("org", { title: "CPF 123.456.789-09 de ana@x.com recusado", category: "Matrícula" })
    const [, , messages] = call.mock.calls[0]
    expect(messages[0].content).toBe("Categoria: Matrícula\nErro: CPF {documento} de {email} recusado")
    expect(result).toMatchObject({ summary: "Falhou.", causes: ["a"], actions: [] })
  })
})
