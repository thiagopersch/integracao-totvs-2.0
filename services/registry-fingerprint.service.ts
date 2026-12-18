import { prisma } from "@/lib/prisma";
import { signature, type RegistryFingerprint } from "@/lib/registry-fingerprint";

const ms = (date: Date | null | undefined) => date?.getTime() ?? 0;

/**
 * The same signature as `fingerprintFromRows`, straight from the database: counts and last update of
 * the live rows (soft-deleted ones are not in the cached lists, so they must not count here either).
 * A dozen small aggregates run in parallel; none returns rows.
 */
export const registryFingerprintService = {
  async current(organizationId: string): Promise<RegistryFingerprint> {
    const live = { organizationId, deletedAt: null };
    const agg = { _count: { _all: true }, _max: { updatedAt: true } } as const;
    const [clients, analysts, branches, requesters, departments, demandTypes, tags, reqClients, reqBranches, reqDepartments, depClients, depRequesters, depBranches] =
      await Promise.all([
        prisma.client.aggregate({ where: live, ...agg }),
        prisma.analyst.aggregate({ where: live, ...agg }),
        prisma.branch.aggregate({ where: live, ...agg }),
        prisma.requester.aggregate({ where: live, ...agg }),
        prisma.department.aggregate({ where: live, ...agg }),
        prisma.demandType.aggregate({ where: live, ...agg }),
        prisma.tag.count({ where: { organizationId } }),
        prisma.requesterClient.count({ where: { requester: live } }),
        prisma.requesterBranch.count({ where: { requester: live, branch: { deletedAt: null } } }),
        prisma.departmentRequester.count({ where: { requester: live } }),
        prisma.departmentClient.count({ where: { department: live } }),
        prisma.departmentRequester.count({ where: { department: live } }),
        prisma.departmentBranch.count({ where: { department: live, branch: { deletedAt: null } } }),
      ]);
    const sig = (a: { _count: { _all: number }; _max: { updatedAt: Date | null } }, ...links: number[]) =>
      signature(a._count._all, ms(a._max.updatedAt), ...links);
    return {
      clients: sig(clients),
      analysts: sig(analysts),
      branches: sig(branches),
      requesters: sig(requesters, reqClients, reqBranches, reqDepartments),
      departments: sig(departments, depClients, depRequesters, depBranches),
      demandTypes: sig(demandTypes),
      tags: signature(tags, 0),
    };
  },
};
