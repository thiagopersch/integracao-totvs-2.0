"use server"

import type { BranchOption } from "@/lib/branches";
import { cacheLife, cacheTag } from "next/cache";
import { dashboardService } from "@/services/dashboard.service";
import { analystDashboardService } from "@/services/analyst-dashboard.service";
import { getRequestContext } from "@/lib/tenant";
import { periodToDateRange, type Period } from "@/lib/period";
import { lastAppDays, toInstantRange } from "@/lib/app-time";
import { monthForPeriod } from "@/lib/contract-usage";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/permissions";
import { requirePermission } from "@/lib/rbac";
import { dashboardClientUsageService } from "@/services/dashboard-client-usage.service";

export async function getDashboardStats(period?: Period | null) {
  const { organizationId, allowedClientIds, userId } = await getRequestContext();
  // Resolved outside the cache so "current month" (year-only/no period) is part of the cache key.
  const attentionMonth = monthForPeriod(period ?? null);
  // The user's own Analyst (if any) also links them to the clients they logged demands for —
  // resolved here so it's part of the cache key, same pattern as getDemandAnalystScope.
  const analyst = await prisma.analyst.findUnique({ where: { userId }, select: { id: true } });
  return getCachedDashboardStats(organizationId, allowedClientIds, period ?? null, attentionMonth, analyst?.id ?? null);
}

async function getCachedDashboardStats(
  organizationId: string,
  allowedClientIds: string[],
  period: Period | null,
  attentionMonth: { year: number; month: number },
  analystId: string | null
) {
  "use cache: remote";
  cacheTag("dashboard");
  cacheLife("aggregates");
  const [stats, analystsUsage] = await Promise.all([
    dashboardService.getStats(organizationId, allowedClientIds, periodToDateRange(period), attentionMonth, analystId),
    analystDashboardService.getMonthlyAnalystUsage(organizationId, allowedClientIds, attentionMonth),
  ]);
  return { ...stats, analystsUsage };
}

// ── Per-client charts (Demandas / Analistas / Integrações tabs) ─────────────────────────────────

export type DashboardUsageOptions = {
  clients: { id: string; name: string; color: string }[]
  analysts: { id: string; name: string; color: string }[]
  branches: BranchOption[]
}

/** Clients (in the user's scope) and — with analysts:read — analysts for the per-client charts. */
export async function getDashboardUsageOptions(): Promise<DashboardUsageOptions> {
  const { organizationId, allowedClientIds, permissions, userId } = await getRequestContext();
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
      // Also of the clients the user's analyst logged demands for: the contract cards include them.
      where: {
        organizationId,
        deletedAt: null,
        OR: [
          { clientId: { in: allowedClientIds } },
          { client: { demands: { some: { deletedAt: null, demandAnalysts: { some: { analyst: { userId } } } } } } },
        ],
      },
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
