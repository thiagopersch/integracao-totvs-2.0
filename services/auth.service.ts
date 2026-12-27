import { prisma } from "@/lib/prisma"
import { hashPassword, comparePassword } from "@/lib/encryption"
import { logger } from "@/lib/logger"
import { rateLimit } from "@/lib/rate-limiter"
import { notificationService } from "@/services/notification.service"
import { buildLoginSuspiciousNotification } from "@/lib/notification-types"
import { passwordPolicyService } from "@/services/password-policy.service"
import type { AuthUser, LoginInput } from "@/types/auth"
import type { User } from "@/generated/prisma/client"
import { sessionColor } from "@/lib/org-brand"

const LOGIN_FAILURE_WINDOW_MS = 15 * 60 * 1000
const LOGIN_FAILURE_THRESHOLD = 3

/** Organizations the account can use now, the home one first. */
async function loadMemberships(userId: string, homeOrganizationId: string) {
  const rows = await prisma.userOrganization.findMany({
    where: { userId, status: true, organization: { status: true, deletedAt: null } },
    select: { organizationId: true, role: true, themeColor: true, organization: { select: { name: true, configs: true } } },
    orderBy: { organization: { name: "asc" } },
  })
  return rows.sort((a, b) => Number(b.organizationId === homeOrganizationId) - Number(a.organizationId === homeOrganizationId))
}
type Membership = Awaited<ReturnType<typeof loadMemberships>>[number]

/** Profile, organization and color come from the membership being used. */
function toAuthUser(user: User, membership?: Membership): AuthUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    image: user.image,
    role: membership?.role ?? user.role,
    organizationId: membership?.organizationId ?? user.organizationId,
    status: user.status,
    changePassword: user.changePassword,
    themeColor: membership ? sessionColor(membership.themeColor, membership.organization.configs) : user.themeColor,
  }
}

let dummyHash: Promise<string> | null = null
function getDummyHash() {
  dummyHash ??= hashPassword("timing-equalizer-not-a-real-password")
  return dummyHash
}

async function loadPermissions(userId: string, organizationId: string): Promise<string[]> {
  const userRoles = await prisma.userRole.findMany({
    where: { userId, role: { organizationId } },
    include: { role: { include: { rolePermissions: { include: { permission: true } } } } },
  })

  const keys = new Set<string>()
  for (const userRole of userRoles) {
    for (const rp of userRole.role.rolePermissions) {
      keys.add(`${rp.permission.resource}:${rp.permission.action}`)
    }
  }
  return Array.from(keys)
}

/** No row here means no client access at all — there's no "unrestricted" role, admins included. */
async function loadAllowedClientIds(userId: string, organizationId: string): Promise<string[]> {
  const userClients = await prisma.userClient.findMany({ where: { userId, client: { organizationId } }, select: { clientId: true } })
  return userClients.map((uc) => uc.clientId)
}

/** Records that the account is in use, at most once an hour. `updatedAt` is kept as it is: it marks
 *  changes to what the user may access, which make open sessions reload. */
async function touchLastAccess(user: { id: string; updatedAt: Date; lastAccessAt: Date | null }) {
  if (user.lastAccessAt && Date.now() - user.lastAccessAt.getTime() < 60 * 60 * 1000) return
  await prisma.user
    .update({ where: { id: user.id }, data: { lastAccessAt: new Date(), updatedAt: user.updatedAt } })
    .catch((error) => logger.warn("Could not record the last access", { error: (error as Error).message }))
}

export const authService = {
  async login(input: LoginInput, ip?: string) {
    // E-mails are saved in lowercase; the exact lookup first covers older accounts that couldn't be
    // converted because another one differs only by case (migration normalize_user_emails).
    const email = input.email.toLowerCase()
    const user =
      (await prisma.user.findUnique({ where: { email: input.email } })) ??
      (input.email === email ? null : await prisma.user.findUnique({ where: { email } }))

    if (!user || user.deletedAt) {
      // Still run a bcrypt compare so response time doesn't reveal which e-mails are registered.
      await comparePassword(input.password, await getDummyHash())
      logger.warn("Login failed: user not found", { email: input.email, ip })
      return null
    }

    if (!user.status) {
      logger.warn("Login failed: inactive user", { email: input.email, ip })
      return null
    }

    const valid = await comparePassword(input.password, user.password)
    if (!valid) {
      logger.warn("Login failed: wrong password", { email: input.email, ip })

      // Reuses the same in-memory limiter as API rate limiting — fires exactly once, on the
      // Nth failure, not on every attempt after (checkRateLimit flips to `allowed: false` past it).
      const attempts = await rateLimit(`login-fail:${email}`, LOGIN_FAILURE_WINDOW_MS, LOGIN_FAILURE_THRESHOLD)
      if (attempts.allowed && attempts.remaining === 0) {
        await notificationService.broadcastToRole(
          user.organizationId,
          "ADMIN",
          buildLoginSuspiciousNotification({ email: input.email, attempts: LOGIN_FAILURE_THRESHOLD })
        )
      }

      return null
    }

    // Expired password (only when the admin set an expiry): signs in, but must pick a new one first.
    const current =
      !user.changePassword && (await passwordPolicyService.isExpired(user))
        ? await prisma.user.update({ where: { id: user.id }, data: { changePassword: true } })
        : user

    const memberships = await loadMemberships(user.id, user.organizationId)
    const membership = memberships[0]
    if (!membership) {
      logger.warn("Login failed: no active organization", { email: input.email, ip })
      return null
    }

    await touchLastAccess(current)

    const [permissions, allowedClientIds] = await Promise.all([
      loadPermissions(user.id, membership.organizationId),
      loadAllowedClientIds(user.id, membership.organizationId),
    ])

    logger.info("Login success", { email: input.email, ip })

    return {
      user: toAuthUser(current, membership),
      /** More than one: the person picks which to open. */
      memberships: memberships.map((m) => ({ organizationId: m.organizationId, role: m.role })),
      permissions,
      allowedClientIds,
      accessStamp: current.updatedAt.getTime(),
    }
  },

  /**
   * Changes whenever the user's profile, status, password, roles or client access change
   * (`users.updated_at`; code that only writes link tables must bump it). One primary-key read,
   * compared on every request so those changes apply without waiting for the refresh interval.
   */
  async getAccessStamp(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { updatedAt: true } })
    return user?.updatedAt.getTime() ?? null
  },

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } })
    if (!user) return { success: false, error: "Usuário não encontrado" }

    const valid = await comparePassword(currentPassword, user.password)
    if (!valid) return { success: false, error: "Senha atual incorreta" }

    const problem = await passwordPolicyService.problem(user, newPassword)
    if (problem) return { success: false, error: problem }

    // Every session opened before now (this one included) stops being accepted — see refreshSession.
    await passwordPolicyService.apply(user, newPassword)

    return { success: true }
  },

  /** Used by the forced "must change password" flow — no current-password check, since the
   *  user got here precisely because their (temporary) password must not be reused. */
  async completeForcedReset(userId: string, newPassword: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } })
    if (!user || user.deletedAt || !user.status) return { success: false as const, error: "Usuário não encontrado" }
    // Without the flag this would be a password change with no current-password check.
    if (!user.changePassword) return { success: false as const, error: "Não há redefinição de senha pendente" }
    const problem = await passwordPolicyService.problem(user, newPassword)
    if (problem) return { success: false as const, error: problem }

    // Drops every session opened with the temporary password — the caller signs in again.
    await passwordPolicyService.apply(user, newPassword)
    return { success: true as const, email: user.email }
  },

  async verifyPassword(userId: string, password: string): Promise<boolean> {
    const user = await prisma.user.findUnique({ where: { id: userId } })
    if (!user) return false
    return comparePassword(password, user.password)
  },

  async getUserById(id: string): Promise<AuthUser | null> {
    const user = await prisma.user.findUnique({ where: { id } })
    if (!user || user.deletedAt) return null
    return toAuthUser(user)
  },

  /**
   * Re-reads role/permissions/client access from the DB — called from the `jwt` callback when the
   * access stamp changes (see getAccessStamp), and at least once per SESSION_REFRESH_INTERVAL as a
   * safety net, so changes apply without a logout.
   *
   * Returns null (session is dropped) when the user was deleted or deactivated, or when their
   * password was changed/reset after `authenticatedAt` (the session's sign-in time).
   */
  async refreshSession(userId: string, authenticatedAt: number, activeOrganizationId?: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
        role: true,
        organizationId: true,
        status: true,
        changePassword: true,
        themeColor: true,
        deletedAt: true,
        passwordChangedAt: true,
        sessionsRevokedAt: true,
        updatedAt: true,
        lastAccessAt: true,
      },
    })
    if (!user || user.deletedAt || !user.status) return null
    if (user.passwordChangedAt && user.passwordChangedAt.getTime() > authenticatedAt) return null
    if (user.sessionsRevokedAt && user.sessionsRevokedAt.getTime() > authenticatedAt) return null

    // The organization in use, if the account still belongs to it; else the home one.
    const memberships = await loadMemberships(user.id, user.organizationId)
    const membership = memberships.find((m) => m.organizationId === activeOrganizationId) ?? memberships[0]
    if (!membership) return null

    await touchLastAccess(user)

    const [permissions, allowedClientIds] = await Promise.all([
      loadPermissions(user.id, membership.organizationId),
      loadAllowedClientIds(user.id, membership.organizationId),
    ])

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image,
        role: membership.role,
        organizationId: membership.organizationId,
        status: user.status,
        changePassword: user.changePassword,
        themeColor: sessionColor(membership.themeColor, membership.organization.configs),
      } satisfies AuthUser,
      permissions,
      allowedClientIds,
      accessStamp: user.updatedAt.getTime(),
    }
  },
}
