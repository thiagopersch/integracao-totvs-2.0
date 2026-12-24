import { describe, expect, it } from "vitest"
import { createResetToken, fillTemplate, hashResetToken, resetLink, textToEmailHtml } from "@/lib/password-reset"

describe("password reset helpers", () => {
  it("creates distinct tokens and stores only their hash", () => {
    const a = createResetToken()
    const b = createResetToken()
    expect(a.token).not.toBe(b.token)
    expect(a.token).toHaveLength(43)
    expect(a.hash).toBe(hashResetToken(a.token))
    expect(a.hash).not.toContain(a.token)
  })

  it("puts the token in the fragment", () => {
    expect(resetLink("https://app.example.com/", "abc")).toBe("https://app.example.com/forgot-password/redefinir#token=abc")
  })

  it("fills known placeholders and keeps unknown ones", () => {
    expect(fillTemplate("Olá {{nome}}, {{ MINUTOS }} min {{x}}", { nome: "Ana", minutos: "5" })).toBe("Olá Ana, 5 min {{x}}")
  })

  it("escapes the text and links the address", () => {
    const html = textToEmailHtml("<b>Oi</b>\nhttps://a.test/#token=1", "https://a.test/#token=1")
    expect(html).toContain("&lt;b&gt;Oi&lt;/b&gt;<br>")
    expect(html).toContain('<a href="https://a.test/#token=1">')
  })
})
