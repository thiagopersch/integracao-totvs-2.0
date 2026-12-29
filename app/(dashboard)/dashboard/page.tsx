import { Suspense } from "react"
import { cookies } from "next/headers"
import { getDashboardGeneral } from "@/actions/dashboard"
import { getDemandPeriodOptions } from "@/actions/demands"
import { DashboardClient } from "./dashboard-client"
import { DashboardSkeleton } from "./dashboard-skeleton"
import { PERIOD_COOKIE_NAME, resolvePeriod } from "@/lib/period"
import { getProjectPortfolio } from "@/queries/projects"
import { getRequestContext } from "@/lib/tenant"
import { hasPermission } from "@/lib/permissions"
import { getTodayDateOnly } from "@/lib/export-period"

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
  const { organizationId, userId, allowedClientIds, permissions } = await getRequestContext()
  // Projects/tasks block only for who can see the Gestão de Projetos module.
  const canSeeProjects = hasPermission(permissions, "projects", "read")
  // Analysts' hours/billing breakdown only for who can see the Analistas module.
  const canSeeAnalystsDashboard = hasPermission(permissions, "analysts", "read")
  // Money view (revenue, cost, expenses, ROI) only for who can read analysts, contracts and expenses.
  const canSeeFinance = canSeeAnalystsDashboard && hasPermission(permissions, "contracts", "read") && hasPermission(permissions, "expenses", "read")

  // Only the tab that opens first: the others are loaded by the browser when visited.
  const [general, periodOptions, projectPortfolio] = await Promise.all([
    getDashboardGeneral(period),
    getDemandPeriodOptions(),
    canSeeProjects ? getProjectPortfolio({ organizationId, userId, allowedClientIds }) : null,
  ])

  return (
    <DashboardClient
      general={general}
      canSeeAnalystsDashboard={canSeeAnalystsDashboard}
      canSeeFinance={canSeeFinance}
      canSeeSoapInsights={hasPermission(permissions, "soap", "history")}
      canSeeBackupInsights={hasPermission(permissions, "backups", "read")}
      canSeeIntegrationApi={hasPermission(permissions, "integrations", "execute")}
      period={period}
      years={periodOptions.years}
      monthsByYear={periodOptions.monthsByYear}
      projectPortfolio={projectPortfolio}
      today={getTodayDateOnly().toISOString().slice(0, 10)}
    />
  )
}
