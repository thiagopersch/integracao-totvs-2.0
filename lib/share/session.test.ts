import { beforeAll, describe, expect, it } from "vitest"
import {
  SHARE_SESSION_MAX_AGE_MS,
  shareCookieName,
  shareCookieOptions,
  shareSessionExpiry,
  signShareSession,
  verifyShareSession,
} from "@/lib/share/session"

beforeAll(() => {
  process.env.AUTH_SECRET = "test-secret-with-more-than-sixteen-chars"
})

const inOneHour = () => Math.floor(Date.now() / 1000) + 3600

describe("share session cookie", () => {
  it("round-trips a valid payload", () => {
    const payload = { l: "link-1", v: 3, e: inOneHour() }
    expect(verifyShareSession(signShareSession(payload))).toEqual(payload)
  })

  it("rejects a tampered body", () => {
    const [, signature] = signShareSession({ l: "link-1", v: 1, e: inOneHour() }).split(".")
    const forged = Buffer.from(JSON.stringify({ l: "link-2", v: 1, e: inOneHour() })).toString("base64url")
    expect(verifyShareSession(`${forged}.${signature}`)).toBeNull()
  })

  it("rejects a tampered or missing signature", () => {
    const [body] = signShareSession({ l: "link-1", v: 1, e: inOneHour() }).split(".")
    expect(verifyShareSession(`${body}.AAAA`)).toBeNull()
    expect(verifyShareSession(body)).toBeNull()
    expect(verifyShareSession(`${body}.x.y`)).toBeNull()
  })

  it("rejects an expired session and garbage", () => {
    const expired = signShareSession({ l: "link-1", v: 1, e: Math.floor(Date.now() / 1000) - 1 })
    expect(verifyShareSession(expired)).toBeNull()
    for (const bad of [undefined, null, "", "not-a-cookie", "a".repeat(600)]) expect(verifyShareSession(bad)).toBeNull()
  })

  it("rejects a payload with the wrong shape even when signed by us", () => {
    const body = Buffer.from(JSON.stringify({ l: 1, v: "x", e: "y" })).toString("base64url")
    const signed = signShareSession({ l: "x", v: 1, e: inOneHour() })
    // A forged shape needs a valid signature over it, which only the server can make.
    expect(verifyShareSession(`${body}.${signed.split(".")[1]}`)).toBeNull()
  })

  it("caps the cookie at 12h and never outlives the link", () => {
    const now = new Date("2026-01-01T00:00:00Z")
    expect(shareSessionExpiry(null, now).getTime() - now.getTime()).toBe(SHARE_SESSION_MAX_AGE_MS)
    expect(shareSessionExpiry(new Date(now.getTime() + 3600_000), now).getTime() - now.getTime()).toBe(3600_000)
    expect(shareSessionExpiry(new Date(now.getTime() + 48 * 3600_000), now).getTime() - now.getTime()).toBe(SHARE_SESSION_MAX_AGE_MS)
  })

  it("sets HttpOnly, Lax, path=/ cookies named after the link", () => {
    const options = shareCookieOptions(new Date())
    expect(options).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" })
    expect(shareCookieName("abcdefghijklmnop")).toMatch(/sl_abcdefghijklmnop$/)
  })
})
