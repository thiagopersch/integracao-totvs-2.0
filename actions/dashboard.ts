"use server"

import type { BranchOption } from "@/lib/branches";
import { cacheLife, cacheTag } from "next/cache";
import { dashboardService } from "@/services/dashboard.service";
import { analystDashboardService } from "@/services/analyst-dashboard.service";
import { getRequestContext } from "@/lib/tenant";
import { periodToDateRange, type Period } from "@/lib/period";
import { lastAppDays, toInstantRange } from "@/lib/app-time";
import { CONTRACT_ATTENTION_PERCENT } from "@/lib/contract-usage";
import { usageMonths } from "@/lib/dashboard-year-usage";
import { dashboardAttentionService } from "@/services/dashboard-attention.service";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/permissions";
import { requirePermission } from "@/lib/rbac";
import { dashboardClientUsageService } from "@/services/dashboard-client-usage.service";

/** Everything at once, for the mobile app. */
export async function getDashboardStats(period?: Period | null) {
  const { organizationId, allowedClientIds } = await getRequestContext();
  const selected = period ?? null;
  const months = usageMonths(selected);
  const [{ stats, ...charts }, analystsUsage, soap] = await Promise.all([
    cachedStats(organizationId, allowedClientIds, selected, months),
    cachedAnalysts(organizationId, allowedClientIds, selected, months),
    // Not cached: the SOAP chart must show the calls just made.
    dashboardService.getSoapOverview(organizationId, allowedClientIds, periodToDateRange(selected)),
  ]);
  return { ...charts, analystsUsage, ...soap, stats: { ...stats, ...soap.stats } };
}

// ── One action per tab of the web dashboard, so changing the period only loads what is on screen ──

/** Visão Geral › Geral: the cards and "precisa de atenção". */
export async function getDashboardGeneral(periodInput: Period | null) {
  const ctx = await requirePermission("dashboard", "view");
  const { organizationId, allowedClientIds } = ctx;
  const period = sanitizePeriod(periodInput);
  const months = usageMonths(period);
  const [counts, soap, contracts, attention, previous] = await Promise.all([
    cachedCounts(organizationId, allowedClientIds),
    dashboardService.getSoapOverview(organizationId, allowedClientIds, periodToDateRange(period)),
    cachedContracts(organizationId, allowedClientIds, period, months),
    dashboardAttentionService.getItems(ctx),
    dashboardAttentionService.getPreviousSoap(ctx, period),
  ]);
  return {
    stats: { ...counts, ...soap.stats },
    callDays: soap.chartData.length,
    calls: soap.chartData.reduce((sum, day) => sum + day.calls, 0),
    nearLimit: contracts.contractsUsage.filter((c) => c.percent >= CONTRACT_ATTENTION_PERCENT).length,
    attention,
    previousSoap: { calls: previous.calls, failures: previous.failures, avgMs: previous.avgMs },
  };
}

export async function getDashboardContracts(periodInput: Period | null) {
  const { organizationId, allowedClientIds } = await requirePermission("dashboard", "view");
  const period = sanitizePeriod(periodInput);
  return cachedContracts(organizationId, allowedClientIds, period, usageMonths(period));
}

export async function getDashboardSoap(periodInput: Period | null) {
  const { organizationId, allowedClientIds } = await requirePermission("dashboard", "view");
  const { chartData, chartClients, recentLogs } = await dashboardService.getSoapOverview(
    organizationId,
    allowedClientIds,
    periodToDateRange(sanitizePeriod(periodInput))
  );
  return { chartData, chartClients, recentLogs };
}

export async function getDashboardStatus() {
  const { organizationId, allowedClientIds } = await requirePermission("dashboard", "view");
  return cachedStatus(organizationId, allowedClientIds);
}

export async function getDashboardHours(periodInput: Period | null) {
  const { organizationId, allowedClientIds } = await requirePermission("dashboard", "view");
  const period = sanitizePeriod(periodInput);
  return cachedHours(organizationId, allowedClientIds, period, usageMonths(period));
}

export async function getDashboardDistribution(periodInput: Period | null) {
  const { organizationId, allowedClientIds } = await requirePermission("dashboard", "view");
  return cachedDistribution(organizationId, allowedClientIds, sanitizePeriod(periodInput));
}

export async function getDashboardAnalysts(periodInput: Period | null) {
  const { organizationId, allowedClientIds } = await requirePermission("dashboard", "view");
  await requirePermission("analysts", "read");
  const period = sanitizePeriod(periodInput);
  return cachedAnalysts(organizationId, allowedClientIds, period, usageMonths(period));
}

function sanitizePeriod(period: Period | null | undefined): Period | null {
  if (!period || !Number.isInteger(period.year) || period.year < 2000 || period.year > 2999) return null;
  const month = period.month && Number.isInteger(period.month) && period.month >= 1 && period.month <= 12 ? period.month : undefined;
  return { year: period.year, month };
}

// `months` is not read by the services: it is resolved outside the cache so that "current month"
// (and how far the running year goes) is part of the cache key.

async function cachedStats(organizationId: string, allowedClientIds: string[], period: Period | null, months: Months) {
  "use cache: remote";
  cacheTag("dashboard");
  cacheLife("aggregates");
  void months;
  return dashboardService.getStats(organizationId, allowedClientIds, period);
}

async function cachedCounts(organizationId: string, allowedClientIds: string[]) {
  "use cache: remote";
  cacheTag("dashboard");
  cacheLife("aggregates");
  return dashboardService.getCounts(organizationId, allowedClientIds);
}

async function cachedStatus(organizationId: string, allowedClientIds: string[]) {
  "use cache: remote";
  cacheTag("dashboard");
  cacheLife("aggregates");
  return dashboardService.getStatusCharts(organizationId, allowedClientIds);
}

async function cachedContracts(organizationId: string, allowedClientIds: string[], period: Period | null, months: Months) {
  "use cache: remote";
  cacheTag("dashboard");
  cacheLife("aggregates");
  void months;
  return dashboardService.getContractsUsage(organizationId, allowedClientIds, period);
}

async function cachedHours(organizationId: string, allowedClientIds: string[], period: Period | null, months: Months) {
  "use cache: remote";
  cacheTag("dashboard");
  cacheLife("aggregates");
  void months;
  return dashboardService.getHoursRanking(organizationId, allowedClientIds, period);
}

async function cachedDistribution(organizationId: string, allowedClientIds: string[], period: Period | null) {
  "use cache: remote";
  cacheTag("dashboard");
  cacheLife("aggregates");
  return dashboardService.getDistribution(organizationId, allowedClientIds, period);
}

async function cachedAnalysts(organizationId: string, allowedClientIds: string[], period: Period | null, months: Months) {
  "use cache: remote";
  cacheTag("dashboard");
  cacheLife("aggregates");
  void months;
  return analystDashboardService.getAnalystUsage(organizationId, allowedClientIds, period);
}

// ── Per-client charts (Demandas / Analistas / Integrações tabs) ─────────────────────────────────

type Months = ReturnType<typeof usageMonths>

export type DashboardUsageOptions = {
  clients: { id: string; name: string; color: string }[]
  analysts: { id: string; name: string; color: string }[]
  branches: BranchOption[]
}

/** Clients (in the user's scope) and — with analysts:read — analysts for the per-client charts. */
export async function getDashboardUsageOptions(): Promise<DashboardUsageOptions> {
  const { organizationId, allowedClientIds, permissions } = await getRequestContext();
  const [clients, analysts, branches] = await Promise.all([
    prisma.client.findMany({
      where: { organizationId, deletedAt: null, id: { in: allowedClientIds } },
      select: { id: true, name: true, color: true },
      orderBy: { name: "asc" },
    }),
    hasPermission(permissions, "analysts", "read")
      ? prisma.analyst.findMany({ where: { organizationId, deletedAt: null }, select: { id: true, name: true, color: true }, orderBy: { name: "asc" } })
      : Promise.resolve([]),
    prisma.branch.findMany({
      where: { organizationId, deletedAt: null, clientId: { in: allowedClientIds } },
      select: { id: true, clientId: true, name: true, color: true, status: true },
      orderBy: { name: "asc" },
    }),
  ]);
  return { clients, analysts, branches };
}

/**
 * Month-by-month hours vs. contract (fixed + extra) in a year, of one client or `"all"` the clients
 * in the user's scope, optionally for one analyst.
 */
export async function getClientYearlyUsage(input: { clientId: string; year: number; analystId?: string | null; branchId?: string | null }) {
  const { organizationId, allowedClientIds, permissions } = await requirePermission("dashboard", "view");
  const allClients = input.clientId === "all";
  if (!allClients && !allowedClientIds.includes(input.clientId)) throw new Error("Cliente não permitido");
  if (input.analystId && !hasPermission(permissions, "analysts", "read")) throw new Error("Sem permissão para ver analistas");
  const year = Number.isInteger(input.year) && input.year > 2000 && input.year < 3000 ? input.year : new Date().getFullYear();
  // Sorted so the same scope always yields the same cache key.
  const clientIds = allClients ? [...allowedClientIds].sort() : [input.clientId];
  return getCachedYearlyUsage(organizationId, clientIds, year, input.analystId ?? null, allClients ? null : (input.branchId ?? null));
}

async function getCachedYearlyUsage(organizationId: string, clientIds: string[], year: number, analystId: string | null, branchId: string | null) {
  "use cache: remote";
  cacheTag("dashboard");
  cacheLife("aggregates");
  return dashboardClientUsageService.yearlyUsage(organizationId, clientIds, year, analystId, branchId, { activeContractsOnly: true });
}

/** Integrações tab filtered by one client (SOAP logs of its TBCs) for the selected period. */
export async function getClientIntegrations(input: { clientId: string; period?: Period | null }) {
  const { organizationId, allowedClientIds } = await requirePermission("dashboard", "view");
  if (!allowedClientIds.includes(input.clientId)) throw new Error("Cliente não permitido");
  const range = periodToDateRange(input.period ?? null);
  return dashboardClientUsageService.integrations(organizationId, input.clientId, range ? toInstantRange(range) : lastAppDays(7), !!range);
}
