import { membersOf } from "@/lib/membership"
import { prisma } from "@/lib/prisma"
import { logger } from "@/lib/logger"
import { securitySettingsService } from "@/services/security-settings.service"
import { googleCalendarService } from "@/services/google-calendar.service"
import { auditService } from "@/services/audit.service"

const DAY_MS = 24 * 60 * 60 * 1000
const before = (days: number, now: number) => new Date(now - days * DAY_MS)

/** Daily clean-up, entirely driven by the security policy: everything is off until an admin sets days. */
export const housekeepingService = {
  async inactivateIdleUsers(now = Date.now()): Promise<number> {
    let total = 0
    for (const { organizationId, policy } of await securitySettingsService.allPolicies()) {
      const days = policy.inactivateUsersAfterDays
      if (days === 0) continue
      const cutoff = before(days, now)
      const idle = await prisma.user.findMany({
        where: {
          ...membersOf(organizationId, { not: "ADMIN" }),
          // An edit or a reactivation restarts the count.
          updatedAt: { lt: cutoff },
          OR: [{ lastAccessAt: { lt: cutoff } }, { lastAccessAt: null, createdAt: { lt: cutoff } }],
        },
        select: { id: true, _count: { select: { memberships: true } } },
      })
      if (idle.length === 0) continue

      const ids = idle.map((u) => u.id)
      // Accounts shared with other organizations lose only this one; the others have their own rules.
      const own = idle.filter((u) => u._count.memberships <= 1).map((u) => u.id)
      await prisma.userOrganization.updateMany({ where: { organizationId, userId: { in: ids } }, data: { status: false } })
      await prisma.user.updateMany({ where: { id: { in: own } }, data: { status: false } })
      await prisma.user.updateMany({ where: { id: { in: ids.filter((id) => !own.includes(id)) } }, data: { updatedAt: new Date() } })
      await googleCalendarService.disconnectMany(own)
      for (const user of idle) {
        await auditService.log({
          action: "UPDATE",
          entity: "User",
          entityId: user.id,
          organizationId,
          newData: { status: false, reason: `Sem acesso há mais de ${days} dias` },
          notify: false,
        })
      }
      total += idle.length
    }
    return total
  },

  async purgeOldRecords(now = Date.now()): Promise<Record<string, number>> {
    const removed: Record<string, number> = {}
    const fallback = await securitySettingsService.get()
    const scopes = (await securitySettingsService.allPolicies()).map(({ organizationId, policy }) => ({
      organizationId: organizationId as string | null,
      policy,
    }))
    // Audit entries without an organization follow the default rules.
    scopes.push({ organizationId: null, policy: fallback })

    for (const { organizationId, policy } of scopes) {
      const where = (days: number) => ({ createdAt: { lt: before(days, now) } })
      const targets = organizationId
        ? ([
            ["soapLogs", policy.soapLogRetentionDays, (days: number) => prisma.soapLog.deleteMany({ where: { ...where(days), organizationId } })],
            ["auditLogs", policy.auditLogRetentionDays, (days: number) => prisma.auditLog.deleteMany({ where: { ...where(days), organizationId } })],
            ["emailLogs", policy.emailLogRetentionDays, (days: number) => prisma.emailLog.deleteMany({ where: { ...where(days), organizationId } })],
            ["apiLogs", policy.apiLogRetentionDays, (days: number) => prisma.apiLog.deleteMany({ where: { ...where(days), organizationId } })],
            ["notifications", policy.notificationRetentionDays, (days: number) => prisma.notification.deleteMany({ where: { ...where(days), organizationId } })],
          ] as const)
        : ([
            ["auditLogs", policy.auditLogRetentionDays, (days: number) => prisma.auditLog.deleteMany({ where: { ...where(days), organizationId: null } })],
          ] as const)
      for (const [name, days, purge] of targets) {
        if (days === 0) continue
        removed[name] = (removed[name] ?? 0) + (await purge(days)).count
      }
    }
    return removed
  },

  async runDaily() {
    const inactivatedUsers = await this.inactivateIdleUsers()
    const removed = await this.purgeOldRecords()
    if (inactivatedUsers || Object.values(removed).some(Boolean)) {
      logger.info("Housekeeping finished", { inactivatedUsers, ...removed })
    }
    return { inactivatedUsers, removed }
  },
}
