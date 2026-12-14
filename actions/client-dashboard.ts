"use server"

// One action per dashboard tab: Server Actions are serialized on the client, so a tab asks once.

import { requireClientDashboard } from "@/lib/client-dashboard-guard"
import { hasPermission } from "@/lib/permissions"
import { getDemandAnalystScope } from "@/lib/demand-scope"
import { periodToDateRange, type Period } from "@/lib/period"
import { lastAppDays, toInstantRange } from "@/lib/app-time"
import { currentMonth } from "@/lib/contract-usage"
import type { HealthFactor } from "@/lib/client-health"
import { clientHealthService } from "@/services/client-health.service"
import { monthsOfPeriod } from "@/lib/finance"
import { trailingMonths } from "@/services/client-dashboard.service"
import {
  cachedClientContracts,
  cachedClientDemands,
  cachedClientFinance,
  cachedClientIntegrationsData,
  cachedClientOverview,
  cachedClientProjects,
} from "@/queries/client-dashboard"

const DEFAULT_WINDOW_DAYS = 30

function sanitizePeriod(period: Period | null | undefined): Period | null {
  if (!period || !Number.isInteger(period.year) || period.year < 2000 || period.year > 2999) return null
  const month =
    period.month && Number.isInteger(period.month) && period.month >= 1 && period.month <= 12 ? period.month : undefined
  return { year: period.year, month }
}

export async function getClientDashboardOverview(clientId: string, branchId: string | null = null) {
  const ctx = await requireClientDashboard(clientId)
  const can = (resource: string, action = "read") => hasPermission(ctx.permissions, resource, action)
  const analystScope = can("demands") ? ((await getDemandAnalystScope(ctx)) ?? null) : null
  return cachedClientOverview(
    ctx.organizationId,
    clientId,
    {
      demands: can("demands"),
      contracts: can("contracts"),
      projects: can("projects"),
      soap: can("soap", "history"),
      backups: can("backups"),
      logs: can("ps_log_analysis", "execute"),
    },
    analystScope,
    branchId || null
  )
}

export async function getClientDashboardIntegrations(clientId: string, periodInput: Period | null) {
  const ctx = await requireClientDashboard(clientId)
  const can = (resource: string, action = "read") => hasPermission(ctx.permissions, resource, action)
  const period = sanitizePeriod(periodInput)
  const calendar = periodToDateRange(period)
  const { gte, lt } = calendar ? toInstantRange(calendar) : lastAppDays(DEFAULT_WINDOW_DAYS)
  const data = await cachedClientIntegrationsData(ctx.organizationId, clientId, gte.toISOString(), lt.toISOString(), {
    soap: can("soap", "history"),
    users: can("integrations", "execute"),
    backups: can("backups"),
    rubeus: can("integrations", "execute"),
    shareLinks: can("share_links"),
  })
  return { ...data, windowLabel: period ? null : `Últimos ${DEFAULT_WINDOW_DAYS} dias` }
}

export async function getClientDashboardDemands(clientId: string, periodInput: Period | null, branchId: string | null = null) {
  const ctx = await requireClientDashboard(clientId, ["demands", "read"])
  const period = sanitizePeriod(periodInput)
  const months = period ? monthsOfPeriod(period, currentMonth()) : trailingMonths()
  const analystScope = (await getDemandAnalystScope(ctx)) ?? null
  return cachedClientDemands(
    ctx.organizationId,
    clientId,
    months,
    analystScope,
    hasPermission(ctx.permissions, "analysts", "read"),
    branchId || null
  )
}

export async function getClientDashboardContracts(clientId: string, periodInput: Period | null) {
  const ctx = await requireClientDashboard(clientId, ["contracts", "read"])
  return cachedClientContracts(ctx.organizationId, clientId, sanitizePeriod(periodInput)?.year ?? currentMonth().year)
}

export async function getClientDashboardProjects(clientId: string) {
  const ctx = await requireClientDashboard(clientId, ["projects", "read"])
  return cachedClientProjects(ctx.organizationId, clientId)
}

/** Same grants as the main dashboard's finance tab: analyst pay is part of the cost. */
export async function getClientDashboardFinance(clientId: string, periodInput: Period | null) {
  const ctx = await requireClientDashboard(clientId, ["analysts", "read"], ["contracts", "read"], ["expenses", "read"])
  const period = sanitizePeriod(periodInput)
  return cachedClientFinance(
    ctx.organizationId,
    clientId,
    period ? monthsOfPeriod(period, currentMonth()) : trailingMonths()
  )
}

/** The score takes everything into account; each line is only shown to who may see its data. */
export async function getClientDashboardHealth(clientId: string) {
  const ctx = await requireClientDashboard(clientId)
  const can = (resource: string, action = "read") => hasPermission(ctx.permissions, resource, action)
  const visible: Record<HealthFactor, boolean> = {
    errors: can("ps_log_analysis", "execute"),
    groups: can("ps_log_analysis", "execute"),
    sync: can("ps_log_analysis", "execute"),
    soap: can("soap", "history"),
    backups: can("backups"),
    contract: can("contracts"),
    demands: can("demands"),
  }
  const health = await clientHealthService.get(ctx.organizationId, clientId)
  const lines = health.lines.filter((line) => visible[line.factor])
  const hidden = health.lines.filter((line) => !visible[line.factor]).reduce((sum, line) => sum + line.points, 0)
  return {
    score: health.score,
    band: health.band,
    lines,
    hiddenPoints: Math.round(hidden),
    lastSyncAt: health.lastSyncAt,
  }
}
