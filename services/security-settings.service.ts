import { prisma } from "@/lib/prisma"
import { logger } from "@/lib/logger"
import { resolveSecurityPolicy, SECURITY_POLICY_DEFAULTS, type SecurityPolicy } from "@/lib/security-policy"

/** How long an instance may keep serving the previous policy after another instance saved it. */
const CACHE_TTL_MS = 30_000

type Cached<T> = { value: T; expiresAt: number }

const policies = new Map<string, Cached<SecurityPolicy>>()
const userOrganizations = new Map<string, Cached<string | null>>()
let primary: Cached<string | null> | null = null

const fresh = <T,>(entry: Cached<T> | null | undefined): entry is Cached<T> => !!entry && entry.expiresAt > performance.now()
const keep = <T,>(value: T): Cached<T> => ({ value, expiresAt: performance.now() + CACHE_TTL_MS })

/** The first registered organization: its rules apply to whoever hasn't signed in yet. */
async function primaryOrganizationId(): Promise<string | null> {
  if (fresh(primary)) return primary.value
  const row = await prisma.organization.findFirst({ orderBy: { createdAt: "asc" }, select: { id: true } })
  primary = keep(row?.id ?? null)
  return primary.value
}

async function readRow(organizationId: string | null) {
  if (organizationId) {
    const own = await prisma.securitySettings.findFirst({ where: { organizationId } })
    if (own) return own
  }
  return prisma.securitySettings.findFirst({ where: { organizationId: null } })
}

/**
 * Admin-editable security policy (/admin/settings?tab=security), one per organization. Without an
 * organization (nobody signed in) the first registered one applies. Falls back to the defaults
 * whenever there is no row or the database can't be read: login and password hashing must never
 * fail because of this.
 *
 * A plain in-memory cache instead of "use cache": it is also read by proxy.ts, where "use cache"
 * doesn't run. The age is measured with performance.now(): Date.now() is rejected while Cache
 * Components prerenders a page that reads the policy.
 */
export const securitySettingsService = {
  async get(organizationId?: string | null): Promise<SecurityPolicy> {
    const known = organizationId ?? (fresh(primary) ? primary.value : undefined)
    const hit = known === undefined ? undefined : policies.get(known ?? "")
    if (fresh(hit)) return hit.value
    let key = organizationId ?? ""
    try {
      const id = organizationId ?? (await primaryOrganizationId())
      key = id ?? ""
      const policy = resolveSecurityPolicy(await readRow(id))
      policies.set(key, keep(policy))
      return policy
    } catch (error) {
      logger.warn("Security settings unreadable, using the last known policy", { error: (error as Error).message })
      return policies.get(key)?.value ?? SECURITY_POLICY_DEFAULTS
    }
  },

  /** The rules of the organization this account belongs to (the default ones for an unknown id). */
  async getForUser(userId: string): Promise<SecurityPolicy> {
    let entry = userOrganizations.get(userId)
    if (!fresh(entry)) {
      const user = await prisma.user
        .findUnique({ where: { id: userId }, select: { organizationId: true } })
        .catch(() => null)
      entry = keep(user?.organizationId ?? null)
      userOrganizations.set(userId, entry)
    }
    return this.get(entry.value)
  },

  /** Same, from what was typed on a login or "forgot password" screen. */
  async getForEmail(email: string): Promise<SecurityPolicy> {
    const user = await prisma.user
      .findFirst({
        where: { email: { equals: email.trim(), mode: "insensitive" }, deletedAt: null },
        select: { organizationId: true },
      })
      .catch(() => null)
    return this.get(user?.organizationId)
  },

  /** Whether the "forgot password" screen has anyone to serve. */
  async forgotPasswordAvailable(): Promise<boolean> {
    if ((await this.get()).forgotPasswordEnabled) return true
    const others = await prisma.securitySettings
      .count({ where: { forgotPasswordEnabled: true, organizationId: { not: null } } })
      .catch(() => 0)
    return others > 0
  },

  /** For the scheduled jobs, which run for every organization. */
  async allPolicies(): Promise<{ organizationId: string; policy: SecurityPolicy }[]> {
    const organizations = await prisma.organization.findMany({ select: { id: true } })
    return Promise.all(organizations.map(async ({ id }) => ({ organizationId: id, policy: await this.get(id) })))
  },

  /** Upserts the organization's row (clamping every value) and drops this instance's cache. */
  async save(input: Partial<SecurityPolicy>, updatedByUserId: string, organizationId: string): Promise<SecurityPolicy> {
    policies.clear()
    const next = resolveSecurityPolicy(input, await this.get(organizationId))
    const data = { ...next, resetTemplateId: next.resetTemplateId || null, changedTemplateId: next.changedTemplateId || null }
    await prisma.securitySettings.upsert({
      where: { organizationId },
      update: { ...data, updatedByUserId },
      create: { ...data, updatedByUserId, organizationId },
    })
    policies.clear()
    return next
  },

  /** Extra floor on top of the password form's own schema (which already requires 8): null when ok. */
  async passwordLengthProblem(password: string, organizationId?: string): Promise<string | null> {
    const { passwordMinLength } = await this.get(organizationId)
    if (password.length < passwordMinLength) {
      return `A senha deve ter no mínimo ${passwordMinLength} caracteres`
    }
    return null
  },
}
