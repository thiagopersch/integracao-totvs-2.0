import { prisma } from "@/lib/prisma"
import { logger } from "@/lib/logger"
import { resolveSecurityPolicy, SECURITY_POLICY_DEFAULTS, type SecurityPolicy } from "@/lib/security-policy"

/** How long an instance may keep serving the previous policy after another instance saved it. */
const CACHE_TTL_MS = 30_000

let cached: { policy: SecurityPolicy; expiresAt: number } | null = null

/**
 * Admin-editable security policy (/admin/settings?tab=security). Platform-wide — see
 * prisma/schema.prisma SecuritySettings for why. Falls back to the defaults whenever the row is
 * missing or the database can't be read: login and password hashing must never fail because of this.
 *
 * A plain in-memory cache instead of "use cache": it is also read by proxy.ts, where "use cache"
 * doesn't run. The age is measured with performance.now(): Date.now() is rejected while Cache
 * Components prerenders a page that reads the policy.
 */
export const securitySettingsService = {
  async get(): Promise<SecurityPolicy> {
    if (cached && cached.expiresAt > performance.now()) return cached.policy
    try {
      const row = await prisma.securitySettings.findFirst()
      const policy = resolveSecurityPolicy(row)
      cached = { policy, expiresAt: performance.now() + CACHE_TTL_MS }
      return policy
    } catch (error) {
      logger.warn("Security settings unreadable, using the last known policy", { error: (error as Error).message })
      return cached?.policy ?? SECURITY_POLICY_DEFAULTS
    }
  },

  /** Upserts the single row (clamping every value) and drops this instance's cache. */
  async save(input: Partial<SecurityPolicy>, updatedByUserId: string): Promise<SecurityPolicy> {
    cached = null
    const next = resolveSecurityPolicy(input, await this.get())
    const existing = await prisma.securitySettings.findFirst({ select: { id: true } })
    if (existing) {
      await prisma.securitySettings.update({ where: { id: existing.id }, data: { ...next, updatedByUserId } })
    } else {
      await prisma.securitySettings.create({ data: { ...next, updatedByUserId } })
    }
    cached = null
    return next
  },

  /** Extra floor on top of the password form's own schema (which already requires 8): null when ok. */
  async passwordLengthProblem(password: string): Promise<string | null> {
    const { passwordMinLength } = await this.get()
    if (password.length < passwordMinLength) {
      return `A senha deve ter no mínimo ${passwordMinLength} caracteres`
    }
    return null
  },
}
