import { describe, expect, it } from "vitest"
import { displayValue, HIDDEN } from "./redact"

describe("dados de organização: o que nunca aparece", () => {
  it("oculta colunas de credencial", () => {
    for (const field of ["password", "apiKey", "fallbackApiKey", "accessToken", "refreshToken", "tokenHash", "pinHash", "clientSecret", "serviceAccountJson", "sentEnc", "emailCodeHash"]) {
      expect(displayValue("X", field, "String", "valor"), field).toBe(HIDDEN)
    }
    expect(displayValue("OutboundWebhook", "url", "String", "https://hooks.example/abc")).toBe(HIDDEN)
  })

  it("mostra o que só tem nome parecido", () => {
    expect(displayValue("X", "tokenLast4", "String", "1234")).toBe("1234")
    expect(displayValue("X", "credentialId", "String", "abc")).toBe("abc")
    expect(displayValue("X", "passwordMinLength", "Int", 8)).toBe("8")
    expect(displayValue("X", "serviceAccountEmail", "String", "a@b.com")).toBe("a@b.com")
  })

  it("mascara segredos dentro de texto e JSON", () => {
    const shown = [
      displayValue("SoapLog", "xmlRequest", "String", "<tot:Password>abc123</tot:Password> Authorization: Basic dXNlcjpzZW5oYQ=="),
      displayValue("X", "configs", "Json", { smtp: { password: "abc123" }, items: [{ apiKey: "abc123" }] }),
      displayValue("X", "url", "String", "https://user:abc123@host/x"),
      displayValue("X", "value", "String", "enc:v1:abc123"),
    ]
    for (const text of shown) {
      expect(text).not.toContain("abc123")
      expect(text).not.toContain("dXNlcjpzZW5oYQ==")
    }
  })
})
