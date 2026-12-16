import { getDashboardStats } from "@/actions/dashboard"
import { getDemandPeriodOptions } from "@/actions/demands"
import { registryScopeOf } from "@/lib/registry-scope"
import { listDemands } from "@/queries/demands"
import { requirePermission } from "@/lib/rbac"
import { hasPermission } from "@/lib/permissions"
import { getDemandAnalystScope } from "@/lib/demand-scope"
import { mobileRoute, periodFromQuery } from "@/lib/mobile-api"

/**
 * The dashboard's demand/hours/contract blocks (the SOAP/backup/finance tabs stay on the web).
 * `?year=&month=` like the web period filter; none = all periods.
 */
export const GET = mobileRoute(async (request) => {
  const ctx = await requirePermission("dashboard", "view")
  const period = periodFromQuery(request.nextUrl.searchParams)
  const analystScope = await getDemandAnalystScope(ctx)

  const [stats, periodOptions, demandTotals] = await Promise.all([
    getDashboardStats(period),
    getDemandPeriodOptions(),
    // Count + hours by client of the period, in the user's own scope (an analyst sees their demands).
    listDemands({ page: 1, pageSize: 1 }, ctx.organizationId, ctx.allowedClientIds, analystScope, period, registryScopeOf(ctx)),
  ])

  const hoursByClient = demandTotals.totalsByClient
  const totalHours = Math.round(hoursByClient.reduce((sum, c) => sum + c.hours, 0) * 100) / 100
  const canSeeAnalysts = hasPermission(ctx.permissions, "analysts", "read")

  return {
    period,
    periodOptions,
    summary: {
      demandCount: demandTotals.meta.total,
      totalHours,
      clientCount: stats.stats.clientCount,
      totalClients: stats.stats.totalClients,
    },
    hoursByClient,
    demandsByStatus: stats.demandsByStatus,
    demandsByPriority: stats.demandsByPriority,
    demandsByType: stats.demandsByType,
    demandsByClient: stats.demandsByClient,
    demandsByAnalyst: canSeeAnalysts ? stats.demandsByAnalyst : [],
    clientHoursRanking: stats.clientHoursRanking,
    contractsUsage: stats.contractsUsage,
    contractsUsageMonthLabel: stats.contractsUsageMonthLabel,
    analystsUsage: canSeeAnalysts
      ? stats.analystsUsage.map((a) => ({
          analystId: a.analystId,
          analystName: a.analystName,
          analystColor: a.analystColor,
          hoursNormal: a.totals.hoursNormal,
          hoursExcess: a.totals.hoursExcess,
        }))
      : [],
  }
})
