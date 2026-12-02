import { describe, expect, it } from "vitest"
import {
  generatePublicId,
  generateShareToken,
  hashIp,
  hashPin,
  hashShareToken,
  isWellFormedPublicId,
  isWellFormedShareToken,
  verifyPin,
} from "@/lib/share/token"

describe("share token", () => {
  it("generates 256-bit url-safe tokens that never repeat", () => {
    const tokens = new Set(Array.from({ length: 200 }, generateShareToken))
    expect(tokens.size).toBe(200)
    for (const token of tokens) expect(isWellFormedShareToken(token)).toBe(true)
  })

  it("stores only a deterministic sha256 of the token", () => {
    const token = generateShareToken()
    expect(hashShareToken(token)).toBe(hashShareToken(token))
    expect(hashShareToken(token)).toMatch(/^[0-9a-f]{64}$/)
    expect(hashShareToken(token)).not.toContain(token)
    expect(hashShareToken(token)).not.toBe(hashShareToken(generateShareToken()))
  })

  it("rejects malformed tokens and ids before any lookup", () => {
    for (const bad of ["", "short", "a".repeat(42), "a".repeat(44), `${"a".repeat(42)}!`, 42, null, undefined]) {
      expect(isWellFormedShareToken(bad)).toBe(false)
    }
    expect(isWellFormedPublicId(generatePublicId())).toBe(true)
    for (const bad of ["", "a".repeat(15), "a".repeat(17), "../../etc/passwd", `${"a".repeat(15)}/`, null]) {
      expect(isWellFormedPublicId(bad)).toBe(false)
    }
  })

  it("verifies the access code with bcrypt", async () => {
    const hash = await hashPin("codigo-secreto")
    expect(hash).not.toContain("codigo-secreto")
    expect(await verifyPin("codigo-secreto", hash)).toBe(true)
    expect(await verifyPin("codigo-errado", hash)).toBe(false)
  })

  it("hashes the visitor IP with a salt, never storing the address", () => {
    expect(hashIp("203.0.113.9", "a")).toBe(hashIp("203.0.113.9", "a"))
    expect(hashIp("203.0.113.9", "a")).not.toBe(hashIp("203.0.113.9", "b"))
    expect(hashIp("203.0.113.9", "a")).not.toContain("203")
  })
})
