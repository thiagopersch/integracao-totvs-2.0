import { describe, expect, it } from "vitest"
import { getShareLinkStatus } from "@/lib/share/status"

const NOW = new Date("2026-03-10T12:00:00.000Z")
const past = new Date("2026-03-10T11:59:59.000Z")
const future = new Date("2026-03-10T12:00:01.000Z")

describe("getShareLinkStatus", () => {
  it("is active while valid and enabled", () => {
    expect(getShareLinkStatus({ isActive: true, revokedAt: null, expiresAt: future }, NOW)).toBe("ACTIVE")
    expect(getShareLinkStatus({ isActive: true, revokedAt: null, expiresAt: null }, NOW)).toBe("ACTIVE")
  })

  it("expires exactly at expiresAt", () => {
    expect(getShareLinkStatus({ isActive: true, revokedAt: null, expiresAt: NOW }, NOW)).toBe("EXPIRED")
    expect(getShareLinkStatus({ isActive: true, revokedAt: null, expiresAt: past }, NOW)).toBe("EXPIRED")
  })

  it("is paused when switched off", () => {
    expect(getShareLinkStatus({ isActive: false, revokedAt: null, expiresAt: future }, NOW)).toBe("PAUSED")
  })

  it("revoked beats expired, which beats paused", () => {
    expect(getShareLinkStatus({ isActive: false, revokedAt: past, expiresAt: past }, NOW)).toBe("REVOKED")
    expect(getShareLinkStatus({ isActive: false, revokedAt: null, expiresAt: past }, NOW)).toBe("EXPIRED")
  })

  it("accepts serialized dates", () => {
    expect(getShareLinkStatus({ isActive: true, revokedAt: null, expiresAt: past.toISOString() }, NOW)).toBe("EXPIRED")
  })
})
