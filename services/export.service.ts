import { prisma } from "@/lib/prisma";
import { activeContractWhere } from "@/lib/contract-active";
import { assertClientAllowed } from "@/lib/client-access";
import { demandIncludeRelations } from "@/services/demand.service";
import { contractUsageService } from "@/services/contract-usage.service";

const DEMAND_STATUS_LABELS: Record<string, string> = {
  PENDING: "Pendente",
  IN_PROGRESS: "Em Andamento",
  COMPLETED: "Concluída",
  CANCELLED: "Cancelada",
};

export const exportService = {
  /** Every non-deleted client the requesting user is allowed to see, regardless of active/inactive
   *  status or whether it currently has a valid contract — the export's real data filter is the
   *  chosen period, applied separately to the demands themselves. */
  async getExportableClients(organizationId: string, allowedClientIds: string[]) {
    return prisma.client.findMany({
      where: {
        deletedAt: null,
        organizationId,
        id: { in: allowedClientIds },
      },
      orderBy: { name: "asc" },
    });
  },

  /**
   * `clientIds` containing "all" (or empty) never means literally every client in the DB — it
   * resolves to `allowedClientIds`, so exports can never surface a client outside the requesting
   * user's scope.
   */
  async getEffectiveClientIds(organizationId: string, allowedClientIds: string[], clientIds: string[]) {
    if (clientIds.length === 0 || clientIds.includes("all")) {
      const clients = await this.getExportableClients(organizationId, allowedClientIds);
      return clients.map((c) => c.id);
    }
    clientIds.forEach((id) => assertClientAllowed(id, allowedClientIds));
    return clientIds;
  },

  async getExportDemands(
    organizationId: string,
    allowedClientIds: string[],
    analystScope: string | undefined,
    clientIds: string[],
    period?: { gte: Date; lt: Date },
    /** Empty = every branch (and demands without one). */
    branchIds: string[] = []
  ) {
    const effectiveClientIds = await this.getEffectiveClientIds(organizationId, allowedClientIds, clientIds);
    const where = {
      deletedAt: null,
      organizationId,
      clientId: { in: effectiveClientIds },
      // Demands have many analysts now (demand_analysts); the old `analystId` column no longer exists.
      ...(analystScope ? { demandAnalysts: { some: { analystId: analystScope } } } : {}),
      ...(period ? { date: period } : {}),
      ...(branchIds.length ? { branchId: { in: branchIds } } : {}),
    };
    const demands = await prisma.demand.findMany({ where, orderBy: { date: "asc" as const }, include: demandIncludeRelations });
    return { demands, effectiveClientIds };
  },

  async getExportChartData(organizationId: string, effectiveClientIds: string[], period?: { gte: Date; lt: Date }, branchIds: string[] = []) {
    const where = {
      deletedAt: null,
      organizationId,
      clientId: { in: effectiveClientIds },
      ...(period ? { date: period } : {}),
      ...(branchIds.length ? { branchId: { in: branchIds } } : {}),
    };

    const [statusRaw, analystRaw, clientRaw, contractsRaw, minutesRaw] = await Promise.all([
      prisma.demand.groupBy({ by: ["status"], where, _count: { id: true } }),
      // A demand with several analysts counts once under each of them.
      prisma.demandAnalyst.groupBy({ by: ["analystId"], where: { demand: where }, _count: { demandId: true }, orderBy: { _count: { demandId: "desc" } }, take: 8 }),
      effectiveClientIds.length > 1
        ? prisma.demand.groupBy({ by: ["clientId"], where, _count: { id: true }, orderBy: { _count: { id: "desc" } }, take: 8 })
        : Promise.resolve([]),
      prisma.clientContract.groupBy({
        by: ["clientId"],
        where: { clientId: { in: effectiveClientIds }, AND: [activeContractWhere(), { OR: [{ type: null }, { type: "COMMIT" }] }] },
        _sum: { contractedHours: true },
      }),
      prisma.demand.groupBy({ by: ["clientId"], where, _sum: { durationMinutes: true } }),
    ]);

    const demandsByStatus = statusRaw.map((d) => ({ name: DEMAND_STATUS_LABELS[d.status] || d.status, value: d._count.id }));

    const analystIds = analystRaw.map((d) => d.analystId);
    const clientIds = clientRaw.map((d) => d.clientId);
    // Independent lookups — fetched together instead of one after another.
    const [analysts, clients, extraByClientId] = await Promise.all([
      analystIds.length ? prisma.analyst.findMany({ where: { id: { in: analystIds } }, select: { id: true, name: true } }) : [],
      clientIds.length ? prisma.client.findMany({ where: { id: { in: clientIds } }, select: { id: true, name: true } }) : [],
      // Extra hours launched for the exported period's months (current month without one).
      contractUsageService.getExtraHoursByClient(organizationId, effectiveClientIds, period),
    ]);
    const analystNameById = new Map(analysts.map((a) => [a.id, a.name]));
    const demandsByAnalyst = analystRaw.map((d) => ({ name: analystNameById.get(d.analystId) || "Desconhecido", value: d._count.demandId }));

    const clientNameById = new Map(clients.map((c) => [c.id, c.name]));
    const demandsByClient = clientRaw.map((d) => ({ name: clientNameById.get(d.clientId) || "Desconhecido", value: d._count.id }));

    const contractedByClientId = new Map(contractsRaw.map((c) => [c.clientId, c._sum.contractedHours || 0]));
    const scopeBalances = await contractUsageService.getClosedScopeBalances(organizationId, effectiveClientIds, period?.gte ?? new Date());
    for (const [clientId, balance] of scopeBalances) {
      contractedByClientId.set(clientId, (contractedByClientId.get(clientId) || 0) + balance);
    }
    for (const [clientId, extra] of extraByClientId) {
      contractedByClientId.set(clientId, (contractedByClientId.get(clientId) || 0) + extra);
    }
    const spentByClientId = new Map(minutesRaw.map((d) => [d.clientId, d._sum.durationMinutes || 0]));
    const rankingClientIds = Array.from(new Set([...contractedByClientId.keys(), ...spentByClientId.keys()]));
    const rankingClients = rankingClientIds.length
      ? await prisma.client.findMany({ where: { id: { in: rankingClientIds } }, select: { id: true, name: true } })
      : [];
    const rankingNameById = new Map(rankingClients.map((c) => [c.id, c.name]));
    const clientHoursRanking = rankingClientIds
      .map((id) => ({
        name: rankingNameById.get(id) || "Desconhecido",
        contratadas: Math.round((contractedByClientId.get(id) || 0) * 100) / 100,
        gastas: Math.round(((spentByClientId.get(id) || 0) / 60) * 100) / 100,
      }))
      .sort((a, b) => b.gastas - a.gastas);

    return { demandsByStatus, demandsByAnalyst, demandsByClient, clientHoursRanking };
  },
};
