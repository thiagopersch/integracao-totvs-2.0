import { describe, expect, it } from "vitest"
import { resolveSecurityPolicy, SECURITY_POLICY_DEFAULTS } from "@/lib/security-policy"

describe("resolveSecurityPolicy", () => {
  it("keeps the previous behaviour when nothing was saved", () => {
    const policy = resolveSecurityPolicy(null)
    expect(policy).toEqual(SECURITY_POLICY_DEFAULTS)
    expect(policy).toMatchObject({
      sessionIdleHours: 168,
      mobileTokenDays: 30,
      loginPerIpMaxAttempts: 10,
      rateLimitUserPerMinute: 300,
      resetTokenTtlMinutes: 5,
      passwordExpiryDays: 0,
      passwordHistoryCount: 0,
    })
  })

  it("clamps numbers to their limits and ignores non-numbers", () => {
    const policy = resolveSecurityPolicy({ resetTokenTtlMinutes: 999, loginPerAccountMaxAttempts: 0, mobileTokenDays: "7" })
    expect(policy.resetTokenTtlMinutes).toBe(60)
    expect(policy.loginPerAccountMaxAttempts).toBe(3)
    expect(policy.mobileTokenDays).toBe(30)
  })

  it("keeps a switched-on retention at or above its floor, and 0 as off", () => {
    expect(resolveSecurityPolicy({ auditLogRetentionDays: 1 }).auditLogRetentionDays).toBe(90)
    expect(resolveSecurityPolicy({ soapLogRetentionDays: 0 }).soapLogRetentionDays).toBe(0)
  })

  it("falls back to the default text when the saved one is empty", () => {
    const policy = resolveSecurityPolicy({ resetEmailSubject: "  ", changedEmailSubject: null })
    expect(policy.resetEmailSubject).toBe(SECURITY_POLICY_DEFAULTS.resetEmailSubject)
    expect(policy.changedEmailSubject).toBe(SECURITY_POLICY_DEFAULTS.changedEmailSubject)
  })
})
