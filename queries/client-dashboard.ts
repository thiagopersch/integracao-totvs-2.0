// Cached reads of the client dashboard. NOT a "use server" module: these trust their organizationId /
// clientId arguments, so every caller resolves them with requireClientDashboard first.

import { cacheLife, cacheTag } from "next/cache"
import type { Month } from "@/lib/finance"
import { clientDashboardService, type OverviewAccess } from "@/services/client-dashboard.service"
import { dashboardFinanceService } from "@/services/dashboard-finance.service"
import { dashboardIntegrationsService } from "@/services/dashboard-integrations.service"
import { dashboardOverviewService } from "@/services/dashboard-overview.service"

export async function cachedClientOverview(
  organizationId: string,
  clientId: string,
  access: OverviewAccess,
  analystScope: string | null,
  branchId: string | null
) {
  "use cache: remote"
  cacheTag("dashboard")
  cacheLife("aggregates")
  return clientDashboardService.getOverview(organizationId, clientId, access, analystScope, branchId)
}

export async function cachedClientIntegrationsData(
  organizationId: string,
  clientId: string,
  gte: string,
  lt: string,
  access: { soap: boolean; users: boolean; backups: boolean; rubeus: boolean; shareLinks: boolean }
) {
  "use cache: remote"
  cacheTag("dashboard")
  cacheLife("aggregates")
  const ids = [clientId]
  const window = { gte: new Date(gte), lt: new Date(lt) }
  const [totvs, backups, registry, rubeus, share] = await Promise.all([
    access.soap ? dashboardIntegrationsService.getTotvs(organizationId, ids, window) : null,
    access.backups ? dashboardIntegrationsService.getBackups(organizationId, ids, window) : null,
    access.backups ? dashboardOverviewService.getClients(organizationId, ids) : null,
    access.rubeus ? dashboardIntegrationsService.getRubeus(organizationId, ids, window) : null,
    access.shareLinks ? clientDashboardService.getShareAccesses(organizationId, clientId, window) : null,
  ])
  return {
    soap: totvs && {
      kpis: totvs.kpis,
      daily: totvs.daily,
      latency: totvs.latency,
      byTbc: totvs.byTbc,
      byService: totvs.byService,
      byMethod: totvs.byMethod,
      byErrorKind: totvs.byErrorKind,
      byUser: access.users ? totvs.byUser : [],
      heatmap: totvs.heatmap,
    },
    backups: backups &&
      registry && {
        kpis: backups.kpis,
        daily: backups.daily,
        byTrigger: backups.byTrigger,
        filtersBySchedule: registry.filtersBySchedule,
        filtersLastBackup: registry.filtersLastBackup,
        tbcLicense: registry.tbcLicense,
      },
    // Only the client-scoped part: the API call figures of this service are organization-wide.
    rubeus: rubeus && {
      generations: rubeus.kpis.generations,
      logsSynced: rubeus.kpis.logsSynced,
      generationsByTool: rubeus.generationsByTool,
      generationsDaily: rubeus.generationsDaily,
    },
    share,
  }
}

export async function cachedClientDemands(
  organizationId: string,
  clientId: string,
  months: Month[],
  analystScope: string | null,
  withAnalysts: boolean,
  branchId: string | null
) {
  "use cache: remote"
  cacheTag("dashboard")
  cacheLife("aggregates")
  return clientDashboardService.getDemands(organizationId, clientId, months, analystScope, withAnalysts, branchId)
}

export async function cachedClientContracts(organizationId: string, clientId: string, year: number) {
  "use cache: remote"
  cacheTag("dashboard")
  cacheLife("aggregates")
  return clientDashboardService.getContracts(organizationId, clientId, year)
}

export async function cachedClientProjects(organizationId: string, clientId: string) {
  "use cache: remote"
  cacheTag("dashboard")
  cacheLife("aggregates")
  return clientDashboardService.getProjects(organizationId, clientId)
}

export async function cachedClientFinance(organizationId: string, clientId: string, months: Month[]) {
  "use cache: remote"
  cacheTag("dashboard")
  cacheLife("aggregates")
  const data = await dashboardFinanceService.getInsights(organizationId, [clientId], months, {
    includeCompanyExpenses: false,
  })
  return {
    kpis: data.kpis,
    monthly: data.monthly,
    analysts: data.analysts,
    expensesByCategory: data.expensesByCategory,
  }
}
