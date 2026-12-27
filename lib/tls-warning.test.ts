import { describe, expect, it } from "vitest"
import { tlsWarning } from "./tls-warning"

describe("tlsWarning", () => {
  it("is silent for a validated https portal", () => {
    expect(tlsWarning("https://portal.example.com", true)).toBeNull()
  })

  it("warns about plain http even with validation on", () => {
    expect(tlsWarning(" HTTP://portal.example.com", true)).toContain("sem HTTPS")
  })

  it("warns when the certificate is not validated", () => {
    expect(tlsWarning("https://portal.example.com", false)).toContain("não será validado")
  })
})
