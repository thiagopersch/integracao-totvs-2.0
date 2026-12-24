import { describe, expect, it } from "vitest"
import { base32Decode, base32Encode, totpCode, verifyTotp } from "./totp"

// RFC 6238 appendix B, SHA-1, truncated to 6 digits.
const secret = base32Encode(Buffer.from("12345678901234567890"))

describe("totp", () => {
  it("round-trips base32", () => {
    expect(base32Decode(secret).toString()).toBe("12345678901234567890")
  })
  it("matches the RFC vectors", () => {
    expect(totpCode(secret, Math.floor(59 / 30))).toBe("287082")
    expect(totpCode(secret, Math.floor(1111111109 / 30))).toBe("081804")
    expect(totpCode(secret, Math.floor(2000000000 / 30))).toBe("279037")
  })
  it("accepts one step of drift and never the same code twice", () => {
    const step = verifyTotp(secret, "287082", null, 89_000)
    expect(step).toBe(1)
    expect(verifyTotp(secret, "287082", step, 59_000)).toBeNull()
    expect(verifyTotp(secret, "287082", null, 150_000)).toBeNull()
    expect(verifyTotp(secret, "28708", null, 59_000)).toBeNull()
  })
})
