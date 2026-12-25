import { describe, expect, it } from "vitest"
import { scrubEvent, scrubText } from "./options"

describe("error monitoring scrubbing", () => {
  it("removes secrets and personal data from messages", () => {
    const text = scrubText('Falha senha=abc123 {"password":"x y"} Basic dXNlcjpwYXNz joao@escola.com 123.456.789-09 https://u:p@host/a?tok=1')
    for (const secret of ["abc123", "x y", "dXNlcjpwYXNz", "joao@escola.com", "123.456.789-09", "u:p@", "tok=1"]) expect(text).not.toContain(secret)
  })
  it("drops SOAP envelopes", () => expect(scrubText("erro <Envelope><Senha>1</Senha></Envelope>")).not.toContain("Senha"))
  it("drops the request, the user and frame variables", () => {
    const event = scrubEvent({
      type: undefined,
      request: { url: "https://x", data: "body" },
      user: { email: "a@b.com" },
      extra: { a: 1 },
      exception: { values: [{ value: "token: zzz", stacktrace: { frames: [{ vars: { senha: "1" } }] } }] },
    })
    expect(event.request).toBeUndefined()
    expect(event.user).toBeUndefined()
    expect(event.extra).toBeUndefined()
    expect(event.exception?.values?.[0].value).toBe("token: ***")
    expect(event.exception?.values?.[0].stacktrace?.frames?.[0].vars).toBeUndefined()
  })
})
