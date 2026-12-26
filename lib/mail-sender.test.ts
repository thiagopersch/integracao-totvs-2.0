import { describe, expect, it } from "vitest"
import { normalizeSender } from "./mail-sender"

describe("normalizeSender", () => {
  it("removes quotes around the whole value", () => {
    expect(normalizeSender('"PerschTech <a@b.com>"')).toBe("PerschTech <a@b.com>")
    expect(normalizeSender(" 'a@b.com' ")).toBe("a@b.com")
  })

  it("keeps a quoted display name", () => {
    expect(normalizeSender('"Empresa, Ltda" <a@b.com>')).toBe('"Empresa, Ltda" <a@b.com>')
    expect(normalizeSender("PerschTech <a@b.com>")).toBe("PerschTech <a@b.com>")
  })
})
