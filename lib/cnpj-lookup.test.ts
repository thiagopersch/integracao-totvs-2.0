import { describe, expect, it } from "vitest"
import { toCompanyData } from "./cnpj-lookup"

describe("toCompanyData", () => {
  it("maps and formats the fields", () => {
    expect(toCompanyData({ razao_social: "ACME LTDA", nome_fantasia: "", email: "A@B.COM", ddd_telefone_1: "1133334444" })).toEqual({
      legalName: "ACME LTDA",
      name: "ACME LTDA",
      email: "a@b.com",
      phone: "(11) 3333-4444",
    })
    expect(toCompanyData({ email: null }).phone).toBe("")
  })
})
