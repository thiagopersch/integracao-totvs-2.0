import { describe, expect, it } from "vitest"
import { lastFour, maskCriteria, maskDigits, maskEmail, maskName, maskToken } from "./mask"

describe("rubeus-crm mask", () => {
  it("masks the token keeping only the last four characters", () => {
    expect(maskToken(lastFour("abcdef1234567890"))).toBe("********7890")
  })
  it("masks documents and phones keeping two digits", () => {
    expect(maskDigits("514.633.524-92")).toBe("*********92")
    expect(maskDigits("+55 (37) 96929-1783")).toBe("***********83")
    expect(maskDigits("")).toBe("")
  })
  it("masks e-mails and names", () => {
    expect(maskEmail("frederico@teste.com")).toBe("f***@teste.com")
    expect(maskName("Silas Pires Teste")).toBe("Silas P. T.")
  })
  it("never keeps the raw term in the history criteria", () => {
    const c = maskCriteria("cpf", "51463352492")
    expect(c.term).not.toContain("514633")
    expect(JSON.stringify(maskCriteria("email", "a@b.com"))).not.toContain("a@b.com")
  })
})
