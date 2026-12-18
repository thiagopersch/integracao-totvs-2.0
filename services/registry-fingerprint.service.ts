import { prisma } from "@/lib/prisma";
import { REGISTRY_KEYS, signature, type RegistryFingerprint, type RegistryKey } from "@/lib/registry-fingerprint";

const ms = (date: Date | null | undefined) => date?.getTime() ?? 0;

type Aggregate = { _count: { _all: number }; _max: { updatedAt: Date | null } };
const sig = (a: Aggregate, ...links: number[]) => signature(a._count._all, ms(a._max.updatedAt), ...links);
const agg = { _count: { _all: true }, _max: { updatedAt: true } } as const;

/**
 * The same signatures as `fingerprintFromRows`, straight from the database: counts and last update of
 * the live rows (soft-deleted ones are not in the cached lists, so they must not count here either;
 * a soft delete also moves `updatedAt`). Each registry is a handful of small aggregates; none returns rows.
 */
const SIGNATURES: Record<RegistryKey, (organizationId: string) => Promise<string>> = {
  clients: async (organizationId) => sig(await prisma.client.aggregate({ where: { organizationId, deletedAt: null }, ...agg })),
  analysts: async (organizationId) => sig(await prisma.analyst.aggregate({ where: { organizationId, deletedAt: null }, ...agg })),
  branches: async (organizationId) => sig(await prisma.branch.aggregate({ where: { organizationId, deletedAt: null }, ...agg })),
  demandTypes: async (organizationId) => sig(await prisma.demandType.aggregate({ where: { organizationId, deletedAt: null }, ...agg })),
  tags: async (organizationId) => sig(await prisma.tag.aggregate({ where: { organizationId, deletedAt: null }, ...agg })),
  roles: async (organizationId) => sig(await prisma.role.aggregate({ where: { organizationId, deletedAt: null }, ...agg })),
  contracts: async (organizationId) =>
    sig(await prisma.clientContract.aggregate({ where: { deletedAt: null, client: { organizationId } }, ...agg })),
  requesters: async (organizationId) => {
    const live = { organizationId, deletedAt: null };
    const [requesters, clients, branches, departments] = await Promise.all([
      prisma.requester.aggregate({ where: live, ...agg }),
      prisma.requesterClient.count({ where: { requester: live } }),
      prisma.requesterBranch.count({ where: { requester: live, branch: { deletedAt: null } } }),
      prisma.departmentRequester.count({ where: { requester: live } }),
    ]);
    return sig(requesters, clients, branches, departments);
  },
  departments: async (organizationId) => {
    const live = { organizationId, deletedAt: null };
    const [departments, clients, requesters, branches] = await Promise.all([
      prisma.department.aggregate({ where: live, ...agg }),
      prisma.departmentClient.count({ where: { department: live } }),
      prisma.departmentRequester.count({ where: { department: live } }),
      prisma.departmentBranch.count({ where: { department: live, branch: { deletedAt: null } } }),
    ]);
    return sig(departments, clients, requesters, branches);
  },
};

export const registryFingerprintService = {
  async current(organizationId: string, keys: readonly RegistryKey[] = REGISTRY_KEYS): Promise<Partial<RegistryFingerprint>> {
    const entries = await Promise.all(keys.map(async (key) => [key, await SIGNATURES[key](organizationId)] as const));
    return Object.fromEntries(entries);
  },
};
