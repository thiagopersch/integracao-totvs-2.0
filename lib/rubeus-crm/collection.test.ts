import { describe, expect, it } from "vitest"
import { buildRequestParams, CRM_COLLECTION, findCrmRequest, toPostmanCollection } from "./collection"
import { limitJson, maskParams, redactResponse } from "./redact"

describe("rubeus-crm collection", () => {
  it("has unique ids and only read requests", () => {
    const ids = CRM_COLLECTION.map((r) => r.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(CRM_COLLECTION.some((r) => /cadastro|exclu|delete|salvar/i.test(r.path))).toBe(false)
  })

  it("validates and types the parameters", () => {
    const def = findCrmRequest("contato-dados-pessoas")!
    expect(() => buildRequestParams(def, {})).toThrow(/ao menos um/)
    expect(() => buildRequestParams(def, { nome: "ab" })).toThrow(/3 letras/)
    expect(buildRequestParams(def, { cpf: "00000000000" })).toEqual({ cpf: "00000000000", naturezaJuridica: 1 })
    expect(() => buildRequestParams(findCrmRequest("contato-dados-pessoa")!, { id: "1; DROP" })).toThrow(/número/)
    expect(() => buildRequestParams(findCrmRequest("int-listar-pessoas")!, { limite: "500" })).toThrow(/100/)
    expect(buildRequestParams(findCrmRequest("int-listar-pessoas")!, {}).limite).toBe(20)
  })

  it("exports a Postman collection with variables and no token value", () => {
    const text = JSON.stringify(toPostmanCollection())
    expect(text).toContain("{{token}}")
    expect(text).toContain("{{crm_url}}")
    expect(toPostmanCollection().variable.find((v) => v.key === "token")?.value).toBe("")
  })
})

describe("rubeus-crm redact", () => {
  it("masks secret keys and any occurrence of the token", () => {
    const token = "abcdef1234567890"
    const out = JSON.stringify(redactResponse({ ok: 1, token: "zzzzzzzz9999", nested: { sessaoAccount: "SESSION1234", note: `x ${token} y` }, list: [{ senha: "pw12345678" }] }, token))
    expect(out).not.toContain(token)
    expect(out).not.toContain("SESSION1234")
    expect(out).not.toContain("pw12345678")
    expect(out).toContain("********7890")
    expect(out).toContain("********9999")
  })

  it("caps huge responses and masks history params", () => {
    expect(limitJson({ a: "x".repeat(300_000) }).truncated).toBe(true)
    const p = maskParams({ id: "12", cpf: "51463352492", email: "a@b.com", nome: "Maria Silva" })
    expect(p.id).toBe("12")
    expect(JSON.stringify(p)).not.toContain("514633")
    expect(JSON.stringify(p)).not.toContain("a@b.com")
    expect(JSON.stringify(p)).not.toContain("Silva")
  })
})
