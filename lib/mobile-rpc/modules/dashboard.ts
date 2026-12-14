import { getClientIntegrations, getClientYearlyUsage, getDashboardStats, getDashboardUsageOptions } from "@/actions/dashboard"
import {
  getBackgroundInsights,
  getBackupInsights,
  getClientsInsights,
  getDemandsInsights,
  getFinanceInsights,
  getOtherIntegrationsInsights,
  getRubeusInsights,
  getTotvsSoapInsights,
} from "@/actions/dashboard-insights"
import { getTodayDateOnly } from "@/lib/export-period"
import { hasPermission } from "@/lib/permissions"
import { getProjectPortfolio } from "@/queries/projects"
import { periodArg, rpc, str, type RpcModule } from "../define"

/**
 * The web dashboard (app/(dashboard)/dashboard), tab by tab, calling the same actions. The insight
 * actions check their own section grants (soap:history, backups:read, …) on top of dashboard:view.
 */
const view = ["dashboard", "view"] as const

export const dashboard: RpcModule = {
  /** Visão Geral + the demand charts: page.tsx's getDashboardStats and what each tab may show. */
  "dashboard.stats": rpc(view, async (ctx, period: unknown) => {
    const can = (resource: string, action: string) => hasPermission(ctx.permissions, resource, action)
    const analysts = can("analysts", "read")
    const stats = await getDashboardStats(periodArg(period))
    return {
      ...stats,
      analystsUsage: analysts ? stats.analystsUsage : [],
      today: getTodayDateOnly().toISOString().slice(0, 10),
      access: {
        projects: can("projects", "read"),
        analysts,
        finance: analysts && can("contracts", "read") && can("expenses", "read"),
        soap: can("soap", "history"),
        backups: can("backups", "read"),
        integrationsApi: can("integrations", "execute"),
      },
    }
  }),
  "dashboard.projects": rpc(["projects", "read"], (ctx) =>
    getProjectPortfolio({
      organizationId: ctx.organizationId,
      userId: ctx.userId,
      allowedClientIds: ctx.allowedClientIds,
    })
  ),
  "dashboard.usageOptions": rpc(view, () => getDashboardUsageOptions()),
  "dashboard.yearlyUsage": rpc(view, (_ctx, input: unknown) => {
    const value = (input ?? {}) as { clientId?: unknown; year?: unknown; analystId?: unknown; branchId?: unknown }
    return getClientYearlyUsage({
      clientId: str(value.clientId) || "all",
      year: Number(value.year),
      analystId: str(value.analystId) || null,
      branchId: str(value.branchId) || null,
    })
  }),
  "dashboard.clientIntegrations": rpc(view, (_ctx, clientId: unknown, period: unknown) =>
    getClientIntegrations({ clientId: str(clientId), period: periodArg(period) })
  ),
  "dashboard.totvs": rpc(view, (_ctx, period: unknown) => getTotvsSoapInsights(periodArg(period))),
  "dashboard.backups": rpc(view, (_ctx, period: unknown) => getBackupInsights(periodArg(period))),
  "dashboard.background": rpc(view, (_ctx, period: unknown) => getBackgroundInsights(periodArg(period))),
  "dashboard.rubeus": rpc(view, (_ctx, period: unknown) => getRubeusInsights(periodArg(period))),
  "dashboard.others": rpc(view, (_ctx, period: unknown) => getOtherIntegrationsInsights(periodArg(period))),
  "dashboard.clients": rpc(view, () => getClientsInsights()),
  "dashboard.demands": rpc(view, (_ctx, period: unknown) => getDemandsInsights(periodArg(period))),
  "dashboard.finance": rpc(view, (_ctx, period: unknown) => getFinanceInsights(periodArg(period))),
}
