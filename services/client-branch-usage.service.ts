import { prisma } from "@/lib/prisma";
import { addBranchUsage, type ClientBranchUsage } from "@/lib/client-branch-split";
import type { Prisma } from "@/generated/prisma/client";

/** Demand minutes and count per client and branch, for the Dashboard tooltips. */
export async function getDemandBranchUsage(where: Prisma.DemandWhereInput): Promise<ClientBranchUsage> {
  const rows = await prisma.demand.groupBy({
    by: ["clientId", "branchId"],
    where,
    _sum: { durationMinutes: true },
    _count: { _all: true },
  });
  const usage: ClientBranchUsage = {};
  for (const r of rows) addBranchUsage(usage, r.clientId, r.branchId, r._sum.durationMinutes ?? 0, r._count._all);
  return usage;
}
