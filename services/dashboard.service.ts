import { membersOf } from "@/lib/membership"
import { toClientChart } from "@/lib/dashboard-client-chart";
import { prisma } from "@/lib/prisma";
import { activeContractWhere } from "@/lib/contract-active";
import { contractUsageService } from "@/services/contract-usage.service";
import { formatMonthLabel } from "@/lib/contract-usage";
import { periodToDateRange } from "@/lib/period";
import { getDemandBranchUsage } from "@/services/client-branch-usage.service";
import { lastAppDays, toInstantRange } from "@/lib/app-time";
import { dashboardIntegrationsService } from "@/services/dashboard-integrations.service";

const DEMAND_STATUS_LABELS: Record<string, string> = {
  PENDING: "Pendente",
  IN_PROGRESS: "Em Andamento",
  COMPLETED: "Concluída",
  CANCELLED: "Cancelada",
};

const DEMAND_STATUS_COLORS: Record<string, string> = {
  PENDING: "#f97316",
  IN_PROGRESS: "#3b82f6",
  COMPLETED: "#22c55e",
  CANCELLED: "#ef4444",
};

const DEMAND_PRIORITY_LABELS: Record<string, string> = {
  LOW: "Baixa",
  MEDIUM: "Média",
  HIGH: "Alta",
  URGENT: "Urgente",
};

const DEMAND_PRIORITY_COLORS: Record<string, string> = {
  LOW: "#22c55e",
  MEDIUM: "#3b82f6",
  HIGH: "#f97316",
  URGENT: "#ef4444",
};

const NO_DEMAND_TYPE_COLOR = "#6b7280";

export const dashboardService = {
  /**
   * The SOAP figures of the dashboard (cards, chart per client and latest executions). Kept apart from
   * `getStats` because they are read live: the calls just made have to be on the chart.
   */
  async getSoapOverview(organizationId: string, allowedClientIds: string[], period: { gte: Date; lt: Date } | undefined) {
    // SOAP logs are instants, so their ranges follow the app's time zone (`period` is the calendar
    // range used by date-only columns). Without a period: today for the cards, last 7 days for the chart.
    const soapRange = period ? toInstantRange(period) : lastAppDays(1);
    const dailyRange = period ? soapRange : lastAppDays(7);
    const soapScope = await dashboardIntegrationsService.soapScopeWhere(organizationId, allowedClientIds);

    const [soap, recentLogs, dailyStats, dailyByClient] = await Promise.all([
      // Same rule as the Integrações tab: only calls of the clients the user has access to.
      dashboardIntegrationsService.getSoapSummary(organizationId, allowedClientIds, soapRange),
      // Only the columns the "últimas execuções" card shows, never the request/response XML.
      prisma.soapLog.findMany({
        take: 10,
        where: { ...soapScope, ...(period ? { createdAt: soapRange } : {}) },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          dataserver: true,
          process: true,
          method: true,
          status: true,
          duration: true,
          error: true,
          createdAt: true,
          user: { select: { name: true } },
        },
      }),
      dashboardIntegrationsService.getSoapDaily(organizationId, allowedClientIds, dailyRange),
      dashboardIntegrationsService.getSoapDailyByClient(organizationId, allowedClientIds, dailyRange),
    ]);

    const chartClientIds = [...new Set(dailyByClient.map((row) => row.clientId))];
    const chartClients = chartClientIds.length
      ? await prisma.client.findMany({ where: { organizationId, id: { in: chartClientIds } }, select: { id: true, name: true, color: true }, orderBy: { name: "asc" } })
      : [];

    return {
      stats: {
        todaySoapCalls: soap.calls,
        failedToday: soap.failures,
        successRate: soap.successRate,
        avgDuration: soap.avgMs,
        medianDuration: soap.medianMs,
        unidentifiedSoapCalls: soap.unidentified,
      },
      recentLogs,
      chartData: toClientChart(dailyStats, dailyByClient, chartClients.map((c) => c.id)),
      chartClients,
    };
  },

  async getStats(
    organizationId: string,
    allowedClientIds: string[],
    period: { gte: Date; lt: Date } | undefined,
    attentionMonth: { year: number; month: number }
  ) {
    const demandDateFilter = period ? { date: period } : {};
    const clientScope = { id: { in: allowedClientIds } };
    const clientIdScope = { clientId: { in: allowedClientIds } };
    const demandWhere = { deletedAt: null, organizationId, ...clientIdScope, ...demandDateFilter };

    const [
      totalClients,
      totalTbcs,
      totalUsers,
      clientCount,
      inactiveTbcs,
      activeFilters,
      inactiveFilters,
      sentencesByCategoryRaw,
      demandsByStatusRaw,
      demandsByAnalystRaw,
      demandsByClientRaw,
      contractsByClient,
      demandMinutesByClient,
      monthlyUsage,
      demandsByTypeRaw,
      demandsByPriorityRaw,
      demandsByTagRaw,
    ] = await Promise.all([
      prisma.client.count({ where: { deletedAt: null, status: true, organizationId, ...clientScope } }),
      prisma.tbc.count({ where: { deletedAt: null, status: true, organizationId, ...clientIdScope } }),
      prisma.user.count({ where: membersOf(organizationId) }),
      prisma.client.count({ where: { deletedAt: null, organizationId, ...clientScope } }),
      prisma.tbc.count({ where: { deletedAt: null, status: false, organizationId, ...clientIdScope } }),
      prisma.filter.count({ where: { deletedAt: null, status: true, organizationId, ...clientIdScope } }),
      prisma.filter.count({ where: { deletedAt: null, status: false, organizationId, ...clientIdScope } }),
      prisma.sentenceCategory.findMany({
        where: { deletedAt: null, organizationId },
        select: { name: true, _count: { select: { sentences: true } } },
        orderBy: { name: "asc" },
      }),
      prisma.demand.groupBy({
        by: ["status"],
        where: demandWhere,
        _count: { id: true },
      }),
      // A demand with several analysts counts once under each of them.
      prisma.demandAnalyst.groupBy({
        by: ["analystId"],
        where: { demand: demandWhere },
        _count: { demandId: true },
        orderBy: { _count: { demandId: "desc" } },
        take: 8,
      }),
      prisma.demand.groupBy({
        by: ["clientId"],
        where: demandWhere,
        _count: { id: true },
        orderBy: { _count: { id: "desc" } },
        take: 8,
      }),
      // Contracted hours reflect currently-active contracts, not a time-bucketed measure —
      // intentionally NOT period-filtered (a past month shouldn't hide the contract's current total).
      prisma.clientContract.groupBy({
        by: ["clientId"],
        where: { client: { organizationId }, ...clientIdScope, AND: [activeContractWhere(), { OR: [{ type: null }, { type: "COMMIT" }] }] },
        _sum: { contractedHours: true },
      }),
      prisma.demand.groupBy({
        by: ["clientId"],
        where: demandWhere,
        _sum: { durationMinutes: true },
      }),
      contractUsageService.getMonthlyUsage(organizationId, attentionMonth, allowedClientIds, { activeContractsOnly: true }),
      // A demand with several types counts once under each of them.
      prisma.demandDemandType.groupBy({
        by: ["demandTypeId"],
        where: { demand: demandWhere },
        _count: { demandId: true },
        orderBy: { _count: { demandId: "desc" } },
        take: 8,
      }),
      prisma.demand.groupBy({ by: ["priority"], where: demandWhere, _count: { id: true } }),
      // A demand with several tags counts once under each of them.
      prisma.demandTag.groupBy({
        by: ["tagId"],
        where: { demand: demandWhere },
        _count: { demandId: true },
        orderBy: { _count: { demandId: "desc" } },
        take: 8,
      }),
    ]);

    // Every contract in force for the clients released to the user, highest consumption first.
    const contractsUsage = monthlyUsage
      .sort((a, b) => b.percent - a.percent)
      .map(({ clientId, clientName, clientColor, usedHours, contractedHours, baseHours, extraHours, percent, level }) => ({
        clientId,
        clientName,
        clientColor,
        usedHours,
        contractedHours,
        baseHours,
        extraHours,
        percent,
        level,
      }));

    // Branch split of the same demands each widget sums: the contracts' month (or, for a closed
    // scope, everything since it started) and the selected period's.
    const month = periodToDateRange(attentionMonth)!;
    const closedScopes = monthlyUsage.filter((u) => u.closedScope && u.since);
    const monthClientIds = monthlyUsage.filter((u) => !closedScopes.includes(u)).map((u) => u.clientId);
    const [demandBranches, monthBranches, ...scopeBranches] = await Promise.all([
      getDemandBranchUsage(demandWhere),
      getDemandBranchUsage({ deletedAt: null, organizationId, clientId: { in: monthClientIds }, date: month }),
      ...closedScopes.map((u) =>
        getDemandBranchUsage({ deletedAt: null, organizationId, clientId: u.clientId, date: { gte: u.since!, lt: month.lt } })
      ),
    ]);
    const contractBranches = Object.assign({}, monthBranches, ...scopeBranches) as typeof monthBranches;

    const clientStatusData = [
      { name: "Ativos", value: totalClients },
      { name: "Inativos", value: Math.max(clientCount - totalClients, 0) },
    ];

    const tbcStatusData = [
      { name: "Ativos", value: totalTbcs },
      { name: "Inativos", value: inactiveTbcs },
    ];

    const filterStatusData = [
      { name: "Ativos", value: activeFilters },
      { name: "Inativos", value: inactiveFilters },
    ];

    const sentencesByCategory = sentencesByCategoryRaw
      .map((c) => ({ name: c.name, value: c._count.sentences }))
      .filter((c) => c.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);

    const statusCount = new Map(demandsByStatusRaw.map((d) => [d.status as string, d._count.id]));
    const demandsByStatus = Object.keys(DEMAND_STATUS_LABELS)
      .filter((status) => statusCount.has(status))
      .map((status) => ({
        key: status,
        name: DEMAND_STATUS_LABELS[status],
        value: statusCount.get(status)!,
        color: DEMAND_STATUS_COLORS[status],
      }));

    const priorityCount = new Map(demandsByPriorityRaw.map((d) => [d.priority as string, d._count.id]));
    const demandsByPriority = Object.keys(DEMAND_PRIORITY_LABELS)
      .filter((priority) => priorityCount.has(priority))
      .map((priority) => ({
        key: priority,
        name: DEMAND_PRIORITY_LABELS[priority],
        value: priorityCount.get(priority)!,
        color: DEMAND_PRIORITY_COLORS[priority],
      }));

    const demandTypeIds = demandsByTypeRaw.map((d) => d.demandTypeId);
    const tagIds = demandsByTagRaw.map((d) => d.tagId);
    const analystIds = demandsByAnalystRaw.map((d) => d.analystId);
    const clientIdsForDemands = demandsByClientRaw.map((d) => d.clientId);
    // Allowance + the extra hours launched for the selected period's months (current month without one).
    const extraHoursByClientId = await contractUsageService.getExtraHoursByClient(
      organizationId,
      allowedClientIds,
      period ?? periodToDateRange(attentionMonth)
    );
    const contractedHoursByClientId = new Map(contractsByClient.map((c) => [c.clientId, c._sum.contractedHours || 0]));
    const scopeBalances = await contractUsageService.getClosedScopeBalances(
      organizationId,
      allowedClientIds,
      (period ?? periodToDateRange(attentionMonth)!).gte
    );
    for (const [clientId, balance] of scopeBalances) {
      contractedHoursByClientId.set(clientId, (contractedHoursByClientId.get(clientId) || 0) + balance);
    }
    for (const [clientId, extra] of extraHoursByClientId) {
      contractedHoursByClientId.set(clientId, (contractedHoursByClientId.get(clientId) || 0) + extra);
    }
    const spentMinutesByClientId = new Map(demandMinutesByClient.map((d) => [d.clientId, d._sum.durationMinutes || 0]));
    const rankingClientIds = Array.from(new Set([...contractedHoursByClientId.keys(), ...spentMinutesByClientId.keys()]));

    // Name/color lookups for the grouped ids — independent, so fetched together instead of one after another.
    const [demandTypes, tags, analysts, clientsForDemands, rankingClients, untypedCount] = await Promise.all([
      demandTypeIds.length
        ? prisma.demandType.findMany({ where: { id: { in: demandTypeIds } }, select: { id: true, name: true, color: true } })
        : [],
      tagIds.length ? prisma.tag.findMany({ where: { id: { in: tagIds } }, select: { id: true, name: true, color: true } }) : [],
      analystIds.length ? prisma.analyst.findMany({ where: { id: { in: analystIds } }, select: { id: true, name: true } }) : [],
      clientIdsForDemands.length
        ? prisma.client.findMany({ where: { id: { in: clientIdsForDemands } }, select: { id: true, name: true, color: true } })
        : [],
      rankingClientIds.length
        ? prisma.client.findMany({ where: { id: { in: rankingClientIds } }, select: { id: true, name: true, color: true } })
        : [],
      // Demands launched before types were required have none.
      prisma.demand.count({ where: { ...demandWhere, demandDemandTypes: { none: {} } } }),
    ]);
    const demandTypeById = new Map(demandTypes.map((t) => [t.id, t]));
    const demandsByType = demandsByTypeRaw.map((d) => {
      const type = demandTypeById.get(d.demandTypeId);
      return { key: d.demandTypeId, name: type?.name ?? "Desconhecido", value: d._count.demandId, color: type?.color ?? NO_DEMAND_TYPE_COLOR };
    });
    if (untypedCount) demandsByType.push({ key: "", name: "Sem tipo", value: untypedCount, color: NO_DEMAND_TYPE_COLOR });

    const tagById = new Map(tags.map((t) => [t.id, t]));
    const demandsByTag = demandsByTagRaw.map((d) => ({
      key: d.tagId,
      name: tagById.get(d.tagId)?.name || "Desconhecido",
      value: d._count.demandId,
      color: tagById.get(d.tagId)?.color || NO_DEMAND_TYPE_COLOR,
    }));

    const analystNameById = new Map(analysts.map((a) => [a.id, a.name]));
    const demandsByAnalyst = demandsByAnalystRaw.map((d) => ({
      key: d.analystId,
      name: analystNameById.get(d.analystId) || "Desconhecido",
      value: d._count.demandId,
    }));

    const clientNameById = new Map(clientsForDemands.map((c) => [c.id, c.name]));
    const clientColorById = new Map(clientsForDemands.map((c) => [c.id, c.color]));
    const demandsByClient = demandsByClientRaw.map((d) => ({
      clientId: d.clientId,
      name: clientNameById.get(d.clientId) || "Desconhecido",
      value: d._count.id,
      color: clientColorById.get(d.clientId) || "#22c55e",
    }));

    const rankingClientNameById = new Map(rankingClients.map((c) => [c.id, c.name]));
    const rankingClientColorById = new Map(rankingClients.map((c) => [c.id, c.color]));
    const clientHoursRanking = rankingClientIds
      .map((clientId) => ({
        clientId,
        name: rankingClientNameById.get(clientId) || "Desconhecido",
        contratadas: Math.round((contractedHoursByClientId.get(clientId) || 0) * 100) / 100,
        gastas: Math.round(((spentMinutesByClientId.get(clientId) || 0) / 60) * 100) / 100,
        color: rankingClientColorById.get(clientId) || "#22c55e",
      }))
      .filter((c) => c.contratadas > 0 || c.gastas > 0)
      .sort((a, b) => b.contratadas - a.contratadas || b.gastas - a.gastas)
      .slice(0, 8);

    return {
      stats: {
        totalClients,
        totalTbcs,
        totalUsers,
        clientCount,
      },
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
      contractsUsageMonthLabel: formatMonthLabel(attentionMonth),
      clientBranchUsage: { demands: demandBranches, contracts: contractBranches },
    };
  },
};
