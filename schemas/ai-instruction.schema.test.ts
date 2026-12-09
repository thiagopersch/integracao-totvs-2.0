import { describe, expect, it } from "vitest"
import { aiInstructionSchema } from "./ai-instruction.schema"

const valid = { title: "Estilo da documentação", usage: "SQL_DOCS", position: 10, content: "Use frases curtas.", status: true }

describe("aiInstructionSchema", () => {
  it("accepts a valid instruction", () => {
    expect(aiInstructionSchema.safeParse(valid).success).toBe(true)
  })

  it.each([
    [{ title: "ab" }, "Título"],
    [{ content: "   " }, "Escreva o texto"],
    [{ content: "x".repeat(20_001) }, "muito longo"],
    [{ usage: "OUTRO" }, "Escolha onde"],
    [{ position: -1 }, "negativa"],
    [{ position: 1.5 }, "inteiro"],
  ])("rejects %j", (patch, message) => {
    const result = aiInstructionSchema.safeParse({ ...valid, ...patch })
    expect(result.success).toBe(false)
    if (!result.success) expect(result.error.issues[0].message).toContain(message)
  })
})
