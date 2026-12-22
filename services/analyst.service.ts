import { prisma } from "@/lib/prisma";
import { activeContractWhere } from "@/lib/contract-active";
import { BaseRepository } from "@/repositories/base.repository";
import type { CreateAnalystInput, UpdateAnalystInput } from "@/schemas/analyst.schema";
import type { Analyst } from "@/generated/prisma/client";

class AnalystRepository extends BaseRepository<Analyst> {
  /** `allowedClientIds`: the only clients the search box may match through demands. */
  constructor(private allowedClientIds: string[] = []) {
    super(prisma.analyst, ["name", "email", "team"], "analysts", "Analyst");
  }

  protected override relationSearchClauses(search: string) {
    const match = { contains: search, mode: "insensitive" as const };
    const live = { deletedAt: null, clientId: { in: this.allowedClientIds } };
    return [
      { demandAnalysts: { some: { demand: { ...live, client: { name: match } } } } },
      { demandAnalysts: { some: { demand: { ...live, branch: { name: match } } } } },
      { demandAnalysts: { some: { demand: { ...live, demandRequesters: { some: { requester: { name: match } } } } } } },
    ];
  }
}

export const analystRepository = new AnalystRepository();

async function withContractsCount<T extends { id: string }>(analysts: T[], allowedClientIds: string[]) {
  if (analysts.length === 0) return analysts.map((a) => ({ ...a, contractsCount: 0 }));

  const analystIds = analysts.map((a) => a.id);
  // Both reads at once: the contracts are found through the same demands, not from the first result.
  const [links, contractCountsByClient] = await Promise.all([
    prisma.demandAnalyst.findMany({
      where: { analystId: { in: analystIds }, demand: { deletedAt: null, clientId: { in: allowedClientIds } } },
      select: { analystId: true, demand: { select: { clientId: true } } },
    }),
    prisma.clientContract.groupBy({
      by: ["clientId"],
      // Only active contracts in force today are counted.
      where: { ...activeContractWhere(), clientId: { in: allowedClientIds }, client: { demands: { some: { deletedAt: null, demandAnalysts: { some: { analystId: { in: analystIds } } } } } } },
      _count: { id: true },
    }),
  ]);
  const clientIds = links.map((l) => ({ analystId: l.analystId, clientId: l.demand.clientId }));

  const countByClient = new Map(contractCountsByClient.map((c) => [c.clientId, c._count.id]));

  const clientsByAnalyst = new Map<string, Set<string>>();
  for (const { analystId, clientId } of clientIds) {
    if (!clientsByAnalyst.has(analystId)) clientsByAnalyst.set(analystId, new Set());
    clientsByAnalyst.get(analystId)!.add(clientId);
  }

  return analysts.map((a) => ({
    ...a,
    contractsCount: [...(clientsByAnalyst.get(a.id) ?? [])].reduce((sum, clientId) => sum + (countByClient.get(clientId) ?? 0), 0),
  }));
}

export const analystService = {
  /** `links` narrows to analysts with demands of those clients / branches / requesters. */
  async list(
    params: Parameters<typeof analystRepository.findAll>[0],
    organizationId: string,
    allowedClientIds: string[],
    links: { clientIds?: string[]; branchIds?: string[]; requesterIds?: string[] } = {},
  ) {
    const demand = {
      deletedAt: null,
      clientId: { in: links.clientIds?.length ? links.clientIds.filter((id) => allowedClientIds.includes(id)) : allowedClientIds },
      ...(links.branchIds?.length ? { branchId: { in: links.branchIds } } : {}),
      ...(links.requesterIds?.length ? { demandRequesters: { some: { requesterId: { in: links.requesterIds } } } } : {}),
    };
    const extraWhere = links.clientIds?.length || links.branchIds?.length || links.requesterIds?.length
      ? { demandAnalysts: { some: { demand } } }
      : undefined;
    const result = await new AnalystRepository(allowedClientIds).findAll(params, organizationId, extraWhere);
    return { ...result, data: await withContractsCount(result.data, allowedClientIds) };
  },

  async listAll(organizationId: string) {
    return analystRepository.listAll(organizationId);
  },

  async getById(id: string, organizationId: string) {
    return analystRepository.findById(id, organizationId);
  },

  async create(input: CreateAnalystInput, organizationId: string) {
    return analystRepository.create({ ...input, organizationId });
  },

  async update(id: string, input: UpdateAnalystInput, organizationId: string) {
    return analystRepository.update(id, input, organizationId);
  },

  async softDelete(id: string, organizationId: string) {
    return analystRepository.softDelete(id, organizationId);
  },

  async setStatus(id: string, status: boolean, organizationId: string) {
    return analystRepository.setStatus(id, status, organizationId);
  },

  async restore(id: string, organizationId: string) {
    return analystRepository.restore(id, organizationId);
  },

  async bulkSoftDelete(ids: string[], organizationId: string) {
    return analystRepository.bulkSoftDelete(ids, organizationId);
  },

  async bulkRestore(ids: string[], organizationId: string) {
    return analystRepository.bulkRestore(ids, organizationId);
  },
};
