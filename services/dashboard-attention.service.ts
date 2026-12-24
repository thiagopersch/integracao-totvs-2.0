import { prisma } from "@/lib/prisma"
import { hasPermission } from "@/lib/permissions"
import { appToday } from "@/lib/contract-active"
import { lastAppDays, toInstantRange } from "@/lib/app-time"
import { previousDateRange } from "@/lib/dashboard-layout"
import { tbcMonitorService } from "@/services/tbc-monitor.service"
import { dashboardIntegrationsService } from "@/services/dashboard-integrations.service"
import type { Period } from "@/lib/period"
import type { RequestContext } from "@/lib/tenant"

export type AttentionItem = { id: string; label: string; href: string; tone: "warning" | "critical" }

const DAY_MS = 24 * 60 * 60 * 1000
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

export const dashboardAttentionService = {
  /** Things with a date or a failure behind them. Near-limit contracts and overdue tasks come from
   *  figures the dashboard already has. */
  async getItems(ctx: RequestContext): Promise<AttentionItem[]> {
    const { organizationId, allowedClientIds, permissions } = ctx
    const today = appToday()
    const [endingContracts, failedBackups, tbcs] = await Promise.all([
      hasPermission(permissions, "contracts", "read")
        ? prisma.clientContract.count({
            where: {
              deletedAt: null,
              status: "ACTIVE",
              clientId: { in: allowedClientIds },
              client: { organizationId, deletedAt: null },
              endDate: { gte: today, lte: new Date(today.getTime() + 30 * DAY_MS) },
            },
          })
        : 0,
      hasPermission(permissions, "backups", "read")
        ? prisma.backupRun.count({
            where: {
              organizationId,
              status: "ERROR",
              startedAt: { gte: new Date(today.getTime() - 7 * DAY_MS) },
              filter: { clientId: { in: allowedClientIds } },
            },
          })
        : 0,
      hasPermission(permissions, "tbcs", "read") ? tbcMonitorService.status(organizationId, allowedClientIds).catch(() => []) : [],
    ])
    const down = tbcs.filter((tbc) => tbc.healthChecks.length > 1 && tbc.healthChecks.slice(0, 2).every((c) => !c.ok)).length

    const items: AttentionItem[] = []
    if (down) {
      items.push({ id: "tbcs", tone: "critical", href: "/totvs/tbcs", label: plural(down, "TBC sem resposta", "TBCs sem resposta") })
    }
    if (failedBackups) {
      items.push({ id: "backups", tone: "critical", href: "/totvs/backups", label: plural(failedBackups, "backup falhou nos últimos 7 dias", "backups falharam nos últimos 7 dias") })
    }
    if (endingContracts) {
      items.push({ id: "contracts", tone: "warning", href: "/operations/contracts", label: plural(endingContracts, "contrato termina em até 30 dias", "contratos terminam em até 30 dias") })
    }
    return items
  },

  /** SOAP figures of the period before the one on screen (yesterday when no period is chosen). */
  async getPreviousSoap(ctx: RequestContext, period: Period | null) {
    const range = period ? toInstantRange(previousDateRange(period)) : { gte: lastAppDays(2).gte, lt: lastAppDays(1).gte }
    return dashboardIntegrationsService.getSoapSummary(ctx.organizationId, ctx.allowedClientIds, range)
  },
}
