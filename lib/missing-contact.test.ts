import { describe, expect, it } from "vitest"
import { missingContact } from "./missing-contact"

describe("missingContact", () => {
  it("names what is missing", () => {
    expect(missingContact({ email: null, phone: "" })).toBe("Sem e-mail e telefone")
    expect(missingContact({ email: "  ", phone: "(11) 90000-0000" })).toBe("Sem e-mail")
    expect(missingContact({ email: "a@exemplo.com", phone: null })).toBe("Sem telefone")
  })

  it("is null for a complete record", () => {
    expect(missingContact({ email: "a@exemplo.com", phone: "11900000000" })).toBeNull()
  })
})
