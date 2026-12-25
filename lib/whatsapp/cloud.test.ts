import { describe, expect, it } from "vitest"
import { buildPayload, normalizePhone } from "./cloud"

describe("whatsapp cloud", () => {
  it("adds the country code to Brazilian numbers", () => {
    expect(normalizePhone("(69) 99999-0000")).toBe("5569999990000")
    expect(normalizePhone("+55 69 3222-0000")).toBe("556932220000")
    expect(normalizePhone("123")).toBeNull()
    expect(normalizePhone(null)).toBeNull()
  })
  it("sends free text without a template", () => expect(buildPayload("55", "a\nb")).toMatchObject({ type: "text", text: { body: "a\nb" } }))
  it("flattens the variable of a template", () => {
    const payload = buildPayload("55", "a\n\n  b\tc", { name: "aviso", language: "pt_BR" })
    expect(payload.type).toBe("template")
    expect(payload).toMatchObject({ template: { components: [{ parameters: [{ text: "a | b | c" }] }] } })
  })
})
