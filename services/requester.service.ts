import { prisma } from "@/lib/prisma";
import { BaseRepository } from "@/repositories/base.repository";
import type { CreateRequesterInput, UpdateRequesterInput } from "@/schemas/requester.schema";
import type { Prisma, Requester } from "@/generated/prisma/client";
import type { BlockingReference } from "@/lib/entity-labels";
import { ENTITY_LABELS } from "@/lib/entity-labels";
import { assertBranchesOfClients, branchIdsOfClients } from "@/services/branch.service";
import type { BranchLink } from "@/lib/branches";
import {
  assertBranchIdsInScope,
  assertClientIdsInScope,
  hiddenBranchIds,
  hiddenClientIds,
  requesterScopeWhere,
  type RegistryScope,
} from "@/lib/registry-scope";

const listInclude = {
  requesterClients: { select: { client: { select: { id: true, name: true, color: true } } }, orderBy: { client: { name: "asc" } } },
  requesterBranches: { where: { branch: { deletedAt: null } }, select: { branch: { select: { id: true, name: true, color: true, clientId: true } } }, orderBy: { branch: { name: "asc" } } },
} satisfies Prisma.RequesterInclude;

export type RequesterWithClients = Prisma.RequesterGetPayload<{ include: typeof listInclude }>;

/** Requester as used by the demand form cascade: its clients and the departments it belongs to. */
export type RequesterOption = Requester & { clientIds: string[]; departmentIds: string[]; branches: BranchLink[] };

class RequesterRepository extends BaseRepository<Requester> {
  /** `allowedClientIds`: the only clients/branches the search box may match. */
  constructor(private allowedClientIds: string[] = []) {
    super(prisma.requester, ["name", "email", "phone"], "requesters", "Requester");
  }

  protected override defaultOrderBy() {
    return { name: "asc" as const };
  }

  protected override listInclude() {
    return listInclude;
  }

  protected override relationSearchClauses(search: string) {
    const match = { contains: search, mode: "insensitive" as const };
    return [
      { requesterClients: { some: { clientId: { in: this.allowedClientIds }, client: { name: match, deletedAt: null } } } },
      { requesterBranches: { some: { branch: { name: match, deletedAt: null, clientId: { in: this.allowedClientIds } } } } },
    ];
  }

  // Client links are part of the requester itself; department links are checked below so a
  // soft-deleted department doesn't keep blocking.
  protected override ownedModels() {
    return ["RequesterClient", "DepartmentRequester", "RequesterBranch"];
  }

  protected override async extraBlockingReferences(id: string): Promise<BlockingReference[]> {
    const count = await prisma.departmentRequester.count({ where: { requesterId: id, department: { deletedAt: null } } });
    return count > 0
      ? [{ model: "DepartmentRequester", label: ENTITY_LABELS.DepartmentRequester, field: "requesterId", count }]
      : [];
  }
}

export const requesterRepository = new RequesterRepository();

/** Every client must be in the organization; returns the de-duplicated ids. */
async function assertClientsInOrganization(ids: string[], organizationId: string) {
  const clientIds = [...new Set(ids)];
  const count = await prisma.client.count({ where: { id: { in: clientIds }, organizationId, deletedAt: null } });
  if (count !== clientIds.length) throw new Error("Cliente não encontrado");
  return clientIds;
}

/** Rows of a shared requester that this user cannot see: kept when they edit the rest. */
async function hiddenLinksOf(id: string, scope: RegistryScope) {
  const current = await prisma.requester.findUnique({
    where: { id },
    select: {
      requesterClients: { select: { clientId: true } },
      requesterBranches: { select: { branchId: true, branch: { select: { clientId: true } } } },
    },
  });
  if (!current) return { clientIds: [] as string[], branchIds: [] as string[] };
  return {
    clientIds: hiddenClientIds(current.requesterClients.map((c) => c.clientId), scope),
    branchIds: hiddenBranchIds(
      current.requesterBranches.map((l) => ({ branchId: l.branchId, clientId: l.branch.clientId })),
      scope
    ),
  };
}

export const requesterService = {
  /** `branchIds` narrows to requesters marked in any of those branches. Only requesters linked to the user's released clients/branches are listed. */
  async list(params: Parameters<typeof requesterRepository.findAll>[0], organizationId: string, scope: RegistryScope, branchIds: string[] = [], clientIds: string[] = []) {
    const extraWhere = {
      ...(clientIds.length ? { requesterClients: { some: { clientId: { in: clientIds } } } } : {}),
      ...(branchIds.length ? { requesterBranches: { some: { branchId: { in: branchIds } } } } : {}),
      ...requesterScopeWhere(scope),
    };
    const result = await new RequesterRepository(scope.allowedClientIds).findAll(params, organizationId, extraWhere);
    const clients = new Set(scope.allowedClientIds);
    return {
      ...result,
      data: (result.data as RequesterWithClients[]).map((r) => ({
        ...r,
        requesterClients: r.requesterClients.filter((link) => clients.has(link.client.id)),
        requesterBranches: r.requesterBranches.filter((link) => clients.has(link.branch.clientId)),
      })),
    };
  },

  /** Unscoped: the cached form options. Callers cut it to the user with `scopeRequesterOptions`. */
  async listAll(organizationId: string): Promise<RequesterOption[]> {
    const rows = await prisma.requester.findMany({
      where: { organizationId, deletedAt: null },
      orderBy: { name: "asc" },
      include: { requesterClients: { select: { clientId: true } }, departmentRequesters: { select: { departmentId: true } }, requesterBranches: { where: { branch: { deletedAt: null } }, select: { branchId: true, branch: { select: { clientId: true } } } } },
    });
    return rows.map(({ requesterClients, departmentRequesters, requesterBranches, ...r }) => ({
      ...r,
      clientIds: requesterClients.map((c) => c.clientId),
      departmentIds: departmentRequesters.map((d) => d.departmentId),
      branches: requesterBranches.map((l) => ({ branchId: l.branchId, clientId: l.branch.clientId })),
    }));
  },

  async getById(id: string, organizationId: string, scope: RegistryScope) {
    return requesterRepository.findById(id, organizationId, requesterScopeWhere(scope));
  },

  /** Throws unless the requester is visible to the user (also for ids of other organizations or clients). */
  async assertVisible(id: string, organizationId: string, scope: RegistryScope) {
    const row = await requesterRepository.findById(id, organizationId, requesterScopeWhere(scope));
    if (!row) throw new Error("Solicitante não encontrado");
    return row;
  },

  async create(input: CreateRequesterInput, organizationId: string, scope: RegistryScope) {
    const { clientIds: ids, branchIds: branches, ...data } = input;
    assertClientIdsInScope(ids, scope);
    const clientIds = await assertClientsInOrganization(ids, organizationId);
    const branchIds = await assertBranchesOfClients(branches, clientIds, organizationId);
    await assertBranchIdsInScope(branchIds, scope);
    return prisma.requester.create({
      data: {
        ...data,
        organizationId,
        requesterClients: { create: clientIds.map((clientId) => ({ clientId })) },
        requesterBranches: { create: branchIds.map((branchId) => ({ branchId })) },
      },
    });
  },

  async update(id: string, input: UpdateRequesterInput, organizationId: string, scope: RegistryScope) {
    const { clientIds: ids, branchIds: branches, ...data } = input;
    await this.assertVisible(id, organizationId, scope);
    assertClientIdsInScope(ids, scope);
    // What the user cannot see stays as it is: only the visible part of the links is replaced.
    const hidden = await hiddenLinksOf(id, scope);
    const submitted = await assertClientsInOrganization(ids, organizationId);
    const clientIds = [...new Set([...submitted, ...hidden.clientIds])];
    const submittedBranches = branches && (await assertBranchesOfClients(branches, submitted, organizationId));
    if (submittedBranches) await assertBranchIdsInScope(submittedBranches, scope);
    const branchIds = submittedBranches && [...new Set([...submittedBranches, ...hidden.branchIds])];
    const keptBranchIds = branches ? [] : await branchIdsOfClients(clientIds);
    return prisma.$transaction(async (tx) => {
      // A removed client: drop links to departments that apply to none of the remaining ones.
      await tx.departmentRequester.deleteMany({
        where: { requesterId: id, department: { departmentClients: { none: { clientId: { in: clientIds } } } } },
      });
      return tx.requester.update({
        where: { id, organizationId },
        data: {
          ...data,
          requesterClients: { deleteMany: {}, create: clientIds.map((clientId) => ({ clientId })) },
          requesterBranches: branchIds
          ? { deleteMany: {}, create: branchIds.map((branchId) => ({ branchId })) }
          : { deleteMany: { branchId: { notIn: keptBranchIds } } },
        },
      });
    });
  },

  async softDelete(id: string, organizationId: string, scope: RegistryScope) {
    await this.assertVisible(id, organizationId, scope);
    return requesterRepository.softDelete(id, organizationId);
  },

  async setStatus(id: string, status: boolean, organizationId: string, scope: RegistryScope) {
    await this.assertVisible(id, organizationId, scope);
    return requesterRepository.setStatus(id, status, organizationId);
  },

  async restore(id: string, organizationId: string, scope: RegistryScope) {
    return requesterRepository.restore(id, organizationId, requesterScopeWhere(scope));
  },

  async bulkSoftDelete(ids: string[], organizationId: string, scope: RegistryScope) {
    return requesterRepository.bulkSoftDelete(ids, organizationId, requesterScopeWhere(scope));
  },

  async bulkRestore(ids: string[], organizationId: string, scope: RegistryScope) {
    return requesterRepository.bulkRestore(ids, organizationId, requesterScopeWhere(scope));
  },
};

/**
 * Cuts the (org-wide, cached) form options to what the user may see: only requesters linked to their
 * clients/branches, and with only the visible links. Done outside the cache so users share one entry.
 */
export function scopeRequesterOptions(rows: RequesterOption[], scope: RegistryScope): RequesterOption[] {
  const clients = new Set(scope.allowedClientIds);
  const unrestricted = new Set(scope.unrestrictedBranchClientIds);
  const allowedBranches = new Set(scope.allowedBranchIds);
  const branchVisible = (b: BranchLink) => clients.has(b.clientId) && (unrestricted.has(b.clientId) || allowedBranches.has(b.branchId));
  return rows
    .filter((r) => r.clientIds.some((id) => clients.has(id)) && (r.branches.length === 0 || r.branches.some(branchVisible)))
    .map((r) => ({ ...r, clientIds: r.clientIds.filter((id) => clients.has(id)), branches: r.branches.filter(branchVisible) }));
}
