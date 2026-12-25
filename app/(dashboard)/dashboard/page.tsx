import { Suspense } from "react"
import { cookies } from "next/headers"
import { getDashboardStats } from "@/actions/dashboard"
import { getDemandPeriodOptions } from "@/actions/demands"
import { DashboardClient } from "./dashboard-client"
import { DashboardSkeleton } from "./dashboard-skeleton"
import { PERIOD_COOKIE_NAME, resolvePeriod } from "@/lib/period"
import { getProjectPortfolio } from "@/queries/projects"
import { getRequestContext } from "@/lib/tenant"
import { hasPermission } from "@/lib/permissions"
import { getTodayDateOnly } from "@/lib/export-period"
import { dashboardAttentionService } from "@/services/dashboard-attention.service"

export default function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardData searchParams={searchParams} />
    </Suspense>
  )
}

async function DashboardData({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const params = await searchParams
  const cookieStore = await cookies()
  const period = resolvePeriod(params, cookieStore.get(PERIOD_COOKIE_NAME)?.value)
  const ctx = await getRequestContext()
  const { organizationId, userId, allowedClientIds, permissions } = ctx
  // Projects/tasks block only for who can see the Gestão de Projetos module.
  const canSeeProjects = hasPermission(permissions, "projects", "read")
  // Analysts' hours/billing breakdown only for who can see the Analistas module.
  const canSeeAnalystsDashboard = hasPermission(permissions, "analysts", "read")
  // Money view (revenue, cost, expenses, ROI) only for who can read analysts, contracts and expenses.
  const canSeeFinance = canSeeAnalystsDashboard && hasPermission(permissions, "contracts", "read") && hasPermission(permissions, "expenses", "read")

  const [
    {
      stats,
      recentLogs,
      chartData,
      chartClients,
      clientStatusData,
      tbcStatusData,
      filterStatusData,
      sentencesByCategory,
      demandsByStatus,
      demandsByPriority,
      demandsByType,
      demandsByTag,
      demandsByAnalyst,
      demandsByClient,
      clientHoursRanking,
      contractsUsage,
      contractsUsageMonthLabel,
      analystsUsage,
      clientBranchUsage,
    },
    periodOptions,
    projectPortfolio,
    attention,
    previousSoap,
  ] = await Promise.all([
    getDashboardStats(period),
    getDemandPeriodOptions(),
    canSeeProjects ? getProjectPortfolio({ organizationId, userId, allowedClientIds }) : null,
    dashboardAttentionService.getItems(ctx),
    dashboardAttentionService.getPreviousSoap(ctx, period),
  ])

  return (
    <DashboardClient
      stats={stats}
      recentLogs={recentLogs}
      chartData={chartData}
      chartClients={chartClients}
      clientStatusData={clientStatusData}
      tbcStatusData={tbcStatusData}
      filterStatusData={filterStatusData}
      sentencesByCategory={sentencesByCategory}
      demandsByStatus={demandsByStatus}
      demandsByPriority={demandsByPriority}
      demandsByType={demandsByType}
      demandsByTag={demandsByTag}
      demandsByAnalyst={demandsByAnalyst}
      demandsByClient={demandsByClient}
      clientHoursRanking={clientHoursRanking}
      contractsUsage={contractsUsage}
      clientBranchUsage={clientBranchUsage}
      contractsUsageMonthLabel={contractsUsageMonthLabel}
      analystsUsage={canSeeAnalystsDashboard ? analystsUsage : []}
      canSeeAnalystsDashboard={canSeeAnalystsDashboard}
      canSeeFinance={canSeeFinance}
      canSeeSoapInsights={hasPermission(permissions, "soap", "history")}
      canSeeBackupInsights={hasPermission(permissions, "backups", "read")}
      canSeeIntegrationApi={hasPermission(permissions, "integrations", "execute")}
      period={period}
      years={periodOptions.years}
      monthsByYear={periodOptions.monthsByYear}
      projectPortfolio={projectPortfolio}
      attention={attention}
      previousSoap={{ calls: previousSoap.calls, failures: previousSoap.failures, avgMs: previousSoap.avgMs }}
      today={getTodayDateOnly().toISOString().slice(0, 10)}
    />
  )
}
