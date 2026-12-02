"use server"

import { cacheLife, cacheTag } from "next/cache";
import { requirePermission } from "@/lib/rbac";
import { hasPermission } from "@/lib/permissions";
import { periodToDateRange, type Period } from "@/lib/period";
import { currentMonth } from "@/lib/contract-usage";
import { monthsOfPeriod, type Month } from "@/lib/finance";
import { dashboardIntegrationsService } from "@/services/dashboard-integrations.service";
import { dashboardOverviewService } from "@/services/dashboard-overview.service";
import { dashboardFinanceService } from "@/services/dashboard-finance.service";

/** Days shown by the integration charts when no period is chosen. */
const DEFAULT_WINDOW_DAYS = 30;

function sanitizePeriod(period: Period | null | undefined): Period | null {
  if (!period || !Number.isInteger(period.year) || period.year < 2000 || period.year > 2999) return null;
  const month = period.month && Number.isInteger(period.month) && period.month >= 1 && period.month <= 12 ? period.month : undefined;
  return { year: period.year, month };
}

/** The range the integration charts cover, as ISO strings so it is part of the cache key. */
function integrationRange(period: Period | null) {
  const range = periodToDateRange(period);
  if (range) return { gte: range.gte.toISOString(), lt: range.lt.toISOString() };
  const lt = new Date();
  return { gte: new Date(lt.getTime() - DEFAULT_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString(), lt: lt.toISOString() };
}

/** A key that stays the same within the hour, so "last 30 days" can be cached without being stale for long. */
function roundedRange(range: { gte: string; lt: string }, hasPeriod: boolean) {
  if (hasPeriod) return range;
  const hour = (iso: string) => `${iso.slice(0, 13)}:00:00.000Z`;
  return { gte: hour(range.gte), lt: hour(range.lt) };
}

// ── Integrações (one action per section, so each loads on its own as it scrolls into view) ─────────
//
// Every action first needs the dashboard, then the permission that owns its data:
//   · SOAP + backups  → soap:history / backups:read (client-scoped data)
//   · API, jobs, e-mail, "calls per user" → integrations:execute (organization-wide, not per client)

async function sectionContext(...grants: [resource: string, action: string][]) {
  const ctx = await requirePermission("dashboard", "view");
  for (const [resource, action] of grants) await requirePermission(resource, action);
  return ctx;
}

async function rangeFor(periodInput: Period | null) {
  const period = sanitizePeriod(periodInput);
  const range = roundedRange(integrationRange(period), !!period);
  return { period, range, windowLabel: period ? null : `Últimos ${DEFAULT_WINDOW_DAYS} dias` };
}

async function cachedTotvs(organizationId: string, allowedClientIds: string[], gte: string, lt: string, includeUsers: boolean) {
  "use cache: remote";
  cacheTag("dashboard");
  cacheLife("aggregates");
  const data = await dashboardIntegrationsService.getTotvs(organizationId, allowedClientIds, { gte: new Date(gte), lt: new Date(lt) });
  // "Calls per user" exposes colleagues' activity: only for who may see organization-wide integration data.
  return includeUsers ? data : { ...data, byUser: [] };
}

async function cachedBackups(organizationId: string, allowedClientIds: string[], gte: string, lt: string) {
  "use cache: remote";
  cacheTag("dashboard");
  cacheLife("aggregates");
  return dashboardIntegrationsService.getBackups(organizationId, allowedClientIds, { gte: new Date(gte), lt: new Date(lt) });
}

async function cachedBackground(organizationId: string, gte: string, lt: string) {
  "use cache: remote";
  cacheTag("dashboard");
  cacheLife("aggregates");
  return dashboardIntegrationsService.getBackground(organizationId, { gte: new Date(gte), lt: new Date(lt) });
}

async function cachedRubeus(organizationId: string, allowedClientIds: string[], gte: string, lt: string) {
  "use cache: remote";
  cacheTag("dashboard");
  cacheLife("aggregates");
  return dashboardIntegrationsService.getRubeus(organizationId, allowedClientIds, { gte: new Date(gte), lt: new Date(lt) });
}

async function cachedOthers(organizationId: string, gte: string, lt: string) {
  "use cache: remote";
  cacheTag("dashboard");
  cacheLife("aggregates");
  return dashboardIntegrationsService.getOthers(organizationId, { gte: new Date(gte), lt: new Date(lt) });
}

/** TOTVS SOAP calls: volume, success rate, latency, who/where, peak hours. Default window: last 30 days. */
export async function getTotvsSoapInsights(periodInput: Period | null) {
  const { organizationId, allowedClientIds, permissions } = await sectionContext(["soap", "history"]);
  const { range, windowLabel } = await rangeFor(periodInput);
  const includeUsers = hasPermission(permissions, "integrations", "execute");
  return { ...(await cachedTotvs(organizationId, [...allowedClientIds].sort(), range.gte, range.lt, includeUsers)), windowLabel };
}

export async function getBackupInsights(periodInput: Period | null) {
  const { organizationId, allowedClientIds } = await sectionContext(["backups", "read"]);
  const { range } = await rangeFor(periodInput);
  return cachedBackups(organizationId, [...allowedClientIds].sort(), range.gte, range.lt);
}

export async function getBackgroundInsights(periodInput: Period | null) {
  const { organizationId } = await sectionContext(["integrations", "execute"]);
  const { range } = await rangeFor(periodInput);
  return cachedBackground(organizationId, range.gte, range.lt);
}

export async function getRubeusInsights(periodInput: Period | null) {
  const { organizationId, allowedClientIds } = await sectionContext(["integrations", "execute"]);
  const { range } = await rangeFor(periodInput);
  return cachedRubeus(organizationId, [...allowedClientIds].sort(), range.gte, range.lt);
}

export async function getOtherIntegrationsInsights(periodInput: Period | null) {
  const { organizationId } = await sectionContext(["integrations", "execute"]);
  const { range } = await rangeFor(periodInput);
  return cachedOthers(organizationId, range.gte, range.lt);
}

// ── Clientes / TBCs / Filtros ──────────────────────────────────────────────────────────────────

async function cachedClients(organizationId: string, allowedClientIds: string[]) {
  "use cache: remote";
  cacheTag("dashboard");
  cacheLife("aggregates");
  return dashboardOverviewService.getClients(organizationId, allowedClientIds);
}

export async function getClientsInsights() {
  const { organizationId, allowedClientIds } = await requirePermission("dashboard", "view");
  return cachedClients(organizationId, [...allowedClientIds].sort());
}

// ── Demandas ───────────────────────────────────────────────────────────────────────────────────

async function cachedDemands(organizationId: string, allowedClientIds: string[], months: Month[]) {
  "use cache: remote";
  cacheTag("dashboard");
  cacheLife("aggregates");
  return dashboardOverviewService.getDemands(organizationId, allowedClientIds, months);
}

/** The months to chart: the selected month's year, the selected year, or the trailing 12 months. */
function demandMonths(period: Period | null): Month[] {
  if (period) return monthsOfPeriod({ year: period.year }, currentMonth());
  const now = currentMonth();
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(now.year, now.month - 1 - (11 - i), 1));
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
  });
}

export async function getDemandsInsights(periodInput: Period | null) {
  const { organizationId, allowedClientIds } = await requirePermission("dashboard", "view");
  return cachedDemands(organizationId, [...allowedClientIds].sort(), demandMonths(sanitizePeriod(periodInput)));
}

// ── Financeiro ─────────────────────────────────────────────────────────────────────────────────

async function cachedFinance(organizationId: string, allowedClientIds: string[], months: Month[]) {
  "use cache: remote";
  cacheTag("dashboard");
  cacheLife("aggregates");
  return dashboardFinanceService.getInsights(organizationId, allowedClientIds, months);
}

/** Revenue, cost, expenses, margin/ROI and what each analyst earns/receives. Needs analysts, contracts and expenses. */
export async function getFinanceInsights(periodInput: Period | null) {
  const { organizationId, allowedClientIds, permissions } = await requirePermission("dashboard", "view");
  if (!canSeeFinance(permissions)) throw new Error("Sem permissão para ver o financeiro");
  return cachedFinance(organizationId, [...allowedClientIds].sort(), monthsOfPeriod(sanitizePeriod(periodInput), currentMonth()));
}

function canSeeFinance(permissions: Parameters<typeof hasPermission>[0]) {
  return hasPermission(permissions, "analysts", "read") && hasPermission(permissions, "contracts", "read") && hasPermission(permissions, "expenses", "read");
}
