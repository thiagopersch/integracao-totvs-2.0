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
    const { inactivateUsersAfterDays } = await securitySettingsService.get()
    if (inactivateUsersAfterDays === 0) return 0
    const cutoff = before(inactivateUsersAfterDays, now)
    const idle = await prisma.user.findMany({
      where: {
        status: true,
        deletedAt: null,
        role: { not: "ADMIN" },
        // An edit or a reactivation restarts the count.
        updatedAt: { lt: cutoff },
        OR: [{ lastAccessAt: { lt: cutoff } }, { lastAccessAt: null, createdAt: { lt: cutoff } }],
      },
      select: { id: true, organizationId: true },
    })
    if (idle.length === 0) return 0

    const ids = idle.map((u) => u.id)
    await prisma.user.updateMany({ where: { id: { in: ids } }, data: { status: false } })
    await googleCalendarService.disconnectMany(ids)
    for (const user of idle) {
      await auditService.log({
        action: "UPDATE",
        entity: "User",
        entityId: user.id,
        organizationId: user.organizationId,
        newData: { status: false, reason: `Sem acesso há mais de ${inactivateUsersAfterDays} dias` },
        notify: false,
      })
    }
    return idle.length
  },

  async purgeOldRecords(now = Date.now()): Promise<Record<string, number>> {
    const policy = await securitySettingsService.get()
    const where = (days: number) => ({ where: { createdAt: { lt: before(days, now) } } })
    const targets = [
      ["soapLogs", policy.soapLogRetentionDays, (days: number) => prisma.soapLog.deleteMany(where(days))],
      ["auditLogs", policy.auditLogRetentionDays, (days: number) => prisma.auditLog.deleteMany(where(days))],
      ["emailLogs", policy.emailLogRetentionDays, (days: number) => prisma.emailLog.deleteMany(where(days))],
      ["apiLogs", policy.apiLogRetentionDays, (days: number) => prisma.apiLog.deleteMany(where(days))],
      ["notifications", policy.notificationRetentionDays, (days: number) => prisma.notification.deleteMany(where(days))],
    ] as const

    const removed: Record<string, number> = {}
    for (const [name, days, purge] of targets) {
      if (days === 0) continue
      removed[name] = (await purge(days)).count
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
