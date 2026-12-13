import { prisma } from "@/lib/prisma";
import { BaseRepository } from "@/repositories/base.repository";
import type { CreateAnalystInput, UpdateAnalystInput } from "@/schemas/analyst.schema";
import type { Analyst } from "@/generated/prisma/client";

class AnalystRepository extends BaseRepository<Analyst> {
  constructor() {
    super(prisma.analyst, ["name", "email", "team"], "analysts", "Analyst");
  }
}

export const analystRepository = new AnalystRepository();

async function withContractsCount<T extends { id: string }>(analysts: T[]) {
  if (analysts.length === 0) return analysts.map((a) => ({ ...a, contractsCount: 0 }));

  const analystIds = analysts.map((a) => a.id);
  // Both reads at once: the contracts are found through the same demands, not from the first result.
  const [links, contractCountsByClient] = await Promise.all([
    prisma.demandAnalyst.findMany({
      where: { analystId: { in: analystIds }, demand: { deletedAt: null } },
      select: { analystId: true, demand: { select: { clientId: true } } },
    }),
    prisma.clientContract.groupBy({
      by: ["clientId"],
      // Only active contracts are counted.
      where: { status: "ACTIVE", client: { demands: { some: { deletedAt: null, demandAnalysts: { some: { analystId: { in: analystIds } } } } } } },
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
  async list(params: Parameters<typeof analystRepository.findAll>[0], organizationId: string) {
    const result = await analystRepository.findAll(params, organizationId);
    return { ...result, data: await withContractsCount(result.data) };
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
