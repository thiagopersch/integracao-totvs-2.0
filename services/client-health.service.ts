import { appDayKey, lastAppDays, startOfAppDay } from "@/lib/app-time"
import { clientHealth, errorSpike, SPIKE_HISTORY_DAYS, type HealthInput } from "@/lib/client-health"
import { currentMonth } from "@/lib/contract-usage"
import { buildRubeusErrorSpikeNotification } from "@/lib/notification-types"
import { prisma } from "@/lib/prisma"
import { contractUsageService } from "@/services/contract-usage.service"
import { dashboardIntegrationsService } from "@/services/dashboard-integrations.service"
import { notificationService } from "@/services/notification.service"
import { rubeusErrorGroupService } from "@/services/rubeus-error-group.service"

const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000

export const clientHealthService = {
  async get(organizationId: string, clientId: string, now = new Date()) {
    await rubeusErrorGroupService.assignPending(organizationId, clientId)
    const today = new Date(`${appDayKey(now)}T00:00:00.000Z`)
    const [errors7d, newGroups, soap, backupFilters, backupFailing, usage, overdueDemands, lastSync] =
      await Promise.all([
        prisma.rubeusLog.count({
          where: { organizationId, clientId, logTypeId: 1, createdAtRubeus: lastAppDays(7, now) },
        }),
        prisma.rubeusErrorGroup.count({ where: { organizationId, clientId, status: "NEW", logs: { some: {} } } }),
        dashboardIntegrationsService.getSoapSummary(organizationId, [clientId], lastAppDays(30, now)),
        prisma.filter.count({ where: { organizationId, clientId, deletedAt: null, status: true } }),
        prisma.filter.count({
          where: { organizationId, clientId, deletedAt: null, status: true, lastBackupStatus: "ERROR" },
        }),
        contractUsageService.getMonthlyUsage(organizationId, currentMonth(), [clientId]),
        // Demand dates are calendar days (UTC midnight).
        prisma.demand.count({
          where: {
            organizationId,
            clientId,
            deletedAt: null,
            status: { in: ["PENDING", "IN_PROGRESS"] },
            date: { lt: today },
          },
        }),
        prisma.rubeusSyncItem.findFirst({
          where: { clientId, status: "DONE", run: { organizationId } },
          orderBy: { finishedAt: "desc" },
          select: { finishedAt: true },
        }),
      ])
    const input: HealthInput = {
      errors7d,
      newGroups,
      soapCalls: soap.calls,
      soapFailures: soap.failures,
      backupFilters,
      backupFailing,
      contractPercent: usage[0]?.percent ?? null,
      overdueDemands,
      hoursSinceSync: lastSync?.finishedAt ? (now.getTime() - lastSync.finishedAt.getTime()) / HOUR_MS : null,
    }
    return { ...clientHealth(input), lastSyncAt: lastSync?.finishedAt?.toISOString() ?? null }
  },

  /**
   * After a client was read: was yesterday far above the usual? At most one alert per client and
   * day, to the users who can see this client's errors.
   */
  async checkSpike(
    organizationId: string,
    clientId: string,
    rule: { minErrors: number; factor: number },
    now = new Date()
  ) {
    const today = startOfAppDay(new Date(`${appDayKey(now)}T00:00:00.000Z`))
    const yesterday = new Date(today.getTime() - DAY_MS)
    const yesterdayKey = appDayKey(yesterday)
    // How far back this client has actually been read: days never read are not "zero errors".
    const first = await prisma.rubeusSyncItem.findFirst({
      where: { clientId, status: "DONE", windowFrom: { not: null }, run: { organizationId } },
      orderBy: { windowFrom: "asc" },
      select: { windowFrom: true },
    })
    if (!first?.windowFrom) return false
    const coveredFrom = startOfAppDay(first.windowFrom)
    const historyFrom = new Date(Math.max(coveredFrom.getTime(), yesterday.getTime() - SPIKE_HISTORY_DAYS * DAY_MS))
    const logs = await prisma.rubeusLog.findMany({
      where: { organizationId, clientId, logTypeId: 1, createdAtRubeus: { gte: historyFrom, lt: today } },
      select: { createdAtRubeus: true },
    })
    const perDay = new Map<string, number>()
    for (const log of logs) {
      const key = appDayKey(log.createdAtRubeus!)
      perDay.set(key, (perDay.get(key) ?? 0) + 1)
    }
    const previous: number[] = []
    for (let day = historyFrom.getTime(); day < yesterday.getTime(); day += DAY_MS)
      previous.push(perDay.get(appDayKey(new Date(day))) ?? 0)
    const errors = perDay.get(yesterdayKey) ?? 0
    const spike = errorSpike(errors, previous, rule)
    if (!spike) return false

    const created = await prisma.clientErrorAlert.createMany({
      data: [{ organizationId, clientId, day: yesterdayKey, errors, average: spike.average }],
      skipDuplicates: true,
    })
    if (!created.count) return false

    const grant = (resource: string, action: string) => ({
      userRoles: { some: { role: { rolePermissions: { some: { permission: { resource, action } } } } } },
    })
    const [client, users] = await Promise.all([
      prisma.client.findUniqueOrThrow({ where: { id: clientId }, select: { name: true } }),
      prisma.user.findMany({
        where: {
          organizationId,
          status: true,
          deletedAt: null,
          // Admins see every client; the others, the ones released to them.
          OR: [{ role: "ADMIN" }, { allowedClients: { some: { clientId } } }],
          AND: [grant("client_dashboard", "view"), grant("ps_log_analysis", "execute")],
        },
        select: { id: true },
      }),
    ])
    const notification = buildRubeusErrorSpikeNotification({
      clientId,
      clientName: client.name,
      day: yesterdayKey,
      errors,
      average: spike.average,
    })
    for (const user of users) await notificationService.create({ organizationId, userId: user.id, ...notification })
    return true
  },
}
