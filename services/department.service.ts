import { prisma } from "@/lib/prisma";
import { BaseRepository } from "@/repositories/base.repository";
import type { CreateDepartmentInput, UpdateDepartmentInput } from "@/schemas/department.schema";
import type { Department, Prisma } from "@/generated/prisma/client";
import { assertBranchesOfClients, branchIdsOfClients } from "@/services/branch.service";
import type { BranchLink } from "@/lib/branches";
import {
  assertBranchIdsInScope,
  assertClientIdsInScope,
  departmentScopeWhere,
  hiddenBranchIds,
  hiddenClientIds,
  requesterScopeWhere,
  type RegistryScope,
} from "@/lib/registry-scope";

const listInclude = {
  departmentClients: { select: { client: { select: { id: true, name: true, color: true } } }, orderBy: { client: { name: "asc" } } },
  departmentRequesters: { select: { requester: { select: { id: true, name: true, color: true, requesterClients: { select: { clientId: true } } } } }, orderBy: { requester: { name: "asc" } } },
  departmentBranches: { where: { branch: { deletedAt: null } }, select: { branch: { select: { id: true, name: true, color: true, clientId: true } } }, orderBy: { branch: { name: "asc" } } },
} satisfies Prisma.DepartmentInclude;

type DepartmentRow = Prisma.DepartmentGetPayload<{ include: typeof listInclude }>;
/** As listed: requesters carry only what the table shows. */
export type DepartmentWithLinks = Omit<DepartmentRow, "departmentRequesters"> & {
  departmentRequesters: { requester: { id: string; name: string; color: string } }[];
};

/** Department as used by the demand form cascade: the clients it applies to and the requesters linked to it. */
export type DepartmentOption = Department & { clientIds: string[]; requesterIds: string[]; branches: BranchLink[] };

class DepartmentRepository extends BaseRepository<Department> {
  /** `allowedClientIds`: the only clients/branches/requesters the search box may match. */
  constructor(private allowedClientIds: string[] = []) {
    super(prisma.department, ["name", "description"], "departments", "Department");
  }

  protected override listInclude() {
    return listInclude;
  }

  protected override relationSearchClauses(search: string) {
    const match = { contains: search, mode: "insensitive" as const };
    return [
      { departmentClients: { some: { clientId: { in: this.allowedClientIds }, client: { name: match, deletedAt: null } } } },
      { departmentBranches: { some: { branch: { name: match, deletedAt: null, clientId: { in: this.allowedClientIds } } } } },
      { departmentRequesters: { some: { requester: { name: match, deletedAt: null, requesterClients: { some: { clientId: { in: this.allowedClientIds } } } } } } },
    ];
  }

  protected override defaultOrderBy() {
    return { name: "asc" as const };
  }

  // Its client/requester links are part of the department itself, never a reason to block deleting it.
  protected override ownedModels() {
    return ["DepartmentClient", "DepartmentRequester", "DepartmentBranch"];
  }
}

export const departmentRepository = new DepartmentRepository();

/** Every client must be in the organization and every requester must belong to one of those clients. */
async function assertLinks(input: { clientIds: string[]; requesterIds: string[] }, organizationId: string) {
  const clientIds = [...new Set(input.clientIds)];
  const clientCount = await prisma.client.count({ where: { id: { in: clientIds }, organizationId, deletedAt: null } });
  if (clientCount !== clientIds.length) throw new Error("Cliente não encontrado");
  const requesterIds = [...new Set(input.requesterIds)];
  const count = await prisma.requester.count({
    where: { id: { in: requesterIds }, organizationId, requesterClients: { some: { clientId: { in: clientIds } } }, deletedAt: null },
  });
  if (count !== requesterIds.length) throw new Error("Há solicitantes que não pertencem aos clientes selecionados");
  return { clientIds, requesterIds };
}

/** Every requester sent by the user must be one they can see. */
async function assertRequestersVisible(requesterIds: string[], organizationId: string, scope: RegistryScope) {
  const ids = [...new Set(requesterIds)];
  if (!ids.length) return;
  const count = await prisma.requester.count({ where: { id: { in: ids }, organizationId, deletedAt: null, ...requesterScopeWhere(scope) } });
  if (count !== ids.length) throw new Error("Solicitante não encontrado");
}

/** Links of a shared department that this user cannot see: they stay when the visible rest is edited. */
async function hiddenLinksOf(id: string, scope: RegistryScope) {
  const current = await prisma.department.findUnique({
    where: { id },
    select: {
      departmentClients: { select: { clientId: true } },
      departmentRequesters: { select: { requesterId: true } },
      departmentBranches: { select: { branchId: true, branch: { select: { clientId: true } } } },
    },
  });
  if (!current) return { clientIds: [] as string[], requesterIds: [] as string[], branchIds: [] as string[] };
  const requesterIds = current.departmentRequesters.map((r) => r.requesterId);
  const visible = requesterIds.length
    ? new Set((await prisma.requester.findMany({ where: { id: { in: requesterIds }, ...requesterScopeWhere(scope) }, select: { id: true } })).map((r) => r.id))
    : new Set<string>();
  return {
    clientIds: hiddenClientIds(current.departmentClients.map((c) => c.clientId), scope),
    requesterIds: requesterIds.filter((rid) => !visible.has(rid)),
    branchIds: hiddenBranchIds(
      current.departmentBranches.map((l) => ({ branchId: l.branchId, clientId: l.branch.clientId })),
      scope
    ),
  };
}

export const departmentService = {
  /** `clientIds` narrows to departments that apply to any of those clients; `branchIds`, to the ones marked in those branches. Only departments of the user's released clients/branches are listed. */
  async list(
    params: Parameters<typeof departmentRepository.findAll>[0],
    organizationId: string,
    scope: RegistryScope,
    clientIds: string[] = [],
    branchIds: string[] = [],
    requesterIds: string[] = [],
  ) {
    const extraWhere = {
      ...(requesterIds.length ? { departmentRequesters: { some: { requesterId: { in: requesterIds } } } } : {}),
      ...(clientIds.length ? { departmentClients: { some: { clientId: { in: clientIds } } } } : {}),
      ...(branchIds.length ? { departmentBranches: { some: { branchId: { in: branchIds } } } } : {}),
      ...departmentScopeWhere(scope),
    };
    const result = await new DepartmentRepository(scope.allowedClientIds).findAll(params, organizationId, extraWhere);
    const clients = new Set(scope.allowedClientIds);
    return {
      ...result,
      data: (result.data as DepartmentRow[]).map((d): DepartmentWithLinks => ({
        ...d,
        departmentClients: d.departmentClients.filter((link) => clients.has(link.client.id)),
        departmentBranches: d.departmentBranches.filter((link) => clients.has(link.branch.clientId)),
        departmentRequesters: d.departmentRequesters
          .filter((link) => link.requester.requesterClients.some((c) => clients.has(c.clientId)))
          .map(({ requester: { id, name, color } }) => ({ requester: { id, name, color } })),
      })),
    };
  },

  /** Unscoped: the cached form options. Callers cut it to the user with `scopeDepartmentOptions`. */
  async listAll(organizationId: string): Promise<DepartmentOption[]> {
    const rows = await prisma.department.findMany({
      where: { organizationId, deletedAt: null },
      orderBy: { name: "asc" },
      include: { departmentClients: { select: { clientId: true } }, departmentRequesters: { select: { requesterId: true } }, departmentBranches: { where: { branch: { deletedAt: null } }, select: { branchId: true, branch: { select: { clientId: true } } } } },
    });
    return rows.map(({ departmentClients, departmentRequesters, departmentBranches, ...d }) => ({
      ...d,
      clientIds: departmentClients.map((c) => c.clientId),
      requesterIds: departmentRequesters.map((r) => r.requesterId),
      branches: departmentBranches.map((l) => ({ branchId: l.branchId, clientId: l.branch.clientId })),
    }));
  },

  async getById(id: string, organizationId: string, scope: RegistryScope) {
    return departmentRepository.findById(id, organizationId, departmentScopeWhere(scope));
  },

  /** Throws unless the department is visible to the user. */
  async assertVisible(id: string, organizationId: string, scope: RegistryScope) {
    const row = await departmentRepository.findById(id, organizationId, departmentScopeWhere(scope));
    if (!row) throw new Error("Setor não encontrado");
    return row;
  },

  async create(input: CreateDepartmentInput, organizationId: string, scope: RegistryScope) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { clientIds: _clientIds, requesterIds: _ids, branchIds: branches, ...data } = input;
    assertClientIdsInScope(input.clientIds, scope);
    await assertRequestersVisible(input.requesterIds, organizationId, scope);
    const { clientIds, requesterIds } = await assertLinks(input, organizationId);
    const branchIds = await assertBranchesOfClients(branches, clientIds, organizationId);
    await assertBranchIdsInScope(branchIds, scope);
    return prisma.department.create({
      data: {
        ...data,
        organizationId,
        departmentClients: { create: clientIds.map((clientId) => ({ clientId })) },
        departmentRequesters: { create: requesterIds.map((requesterId) => ({ requesterId })) },
        departmentBranches: { create: branchIds.map((branchId) => ({ branchId })) },
      },
    });
  },

  async update(id: string, input: UpdateDepartmentInput, organizationId: string, scope: RegistryScope) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { clientIds: _clientIds, requesterIds: _ids, branchIds: branches, ...data } = input;
    await this.assertVisible(id, organizationId, scope);
    assertClientIdsInScope(input.clientIds, scope);
    await assertRequestersVisible(input.requesterIds, organizationId, scope);
    // What the user cannot see stays as it is: only the visible part of the links is replaced.
    const hidden = await hiddenLinksOf(id, scope);
    const submitted = await assertLinks(input, organizationId);
    const clientIds = [...new Set([...submitted.clientIds, ...hidden.clientIds])];
    const requesterIds = [...new Set([...submitted.requesterIds, ...hidden.requesterIds])];
    const submittedBranches = branches && (await assertBranchesOfClients(branches, submitted.clientIds, organizationId));
    if (submittedBranches) await assertBranchIdsInScope(submittedBranches, scope);
    const branchIds = submittedBranches && [...new Set([...submittedBranches, ...hidden.branchIds])];
    const keptBranchIds = branches ? [] : await branchIdsOfClients(clientIds);
    return prisma.department.update({
      where: { id, organizationId },
      data: {
        ...data,
        departmentClients: { deleteMany: {}, create: clientIds.map((clientId) => ({ clientId })) },
        departmentRequesters: { deleteMany: {}, create: requesterIds.map((requesterId) => ({ requesterId })) },
        departmentBranches: branchIds
          ? { deleteMany: {}, create: branchIds.map((branchId) => ({ branchId })) }
          : { deleteMany: { branchId: { notIn: keptBranchIds } } },
      },
    });
  },

  async softDelete(id: string, organizationId: string, scope: RegistryScope) {
    await this.assertVisible(id, organizationId, scope);
    return departmentRepository.softDelete(id, organizationId);
  },

  async restore(id: string, organizationId: string, scope: RegistryScope) {
    return departmentRepository.restore(id, organizationId, departmentScopeWhere(scope));
  },

  async bulkSoftDelete(ids: string[], organizationId: string, scope: RegistryScope) {
    return departmentRepository.bulkSoftDelete(ids, organizationId, departmentScopeWhere(scope));
  },

  async bulkRestore(ids: string[], organizationId: string, scope: RegistryScope) {
    return departmentRepository.bulkRestore(ids, organizationId, departmentScopeWhere(scope));
  },
};

/**
 * Cuts the (org-wide, cached) form options to what the user may see: only departments of their
 * clients/branches, and with only the visible clients, requesters and branches.
 */
export function scopeDepartmentOptions(
  rows: DepartmentOption[],
  scope: RegistryScope,
  visibleRequesterIds: Set<string>
): DepartmentOption[] {
  const clients = new Set(scope.allowedClientIds);
  const unrestricted = new Set(scope.unrestrictedBranchClientIds);
  const allowedBranches = new Set(scope.allowedBranchIds);
  const branchVisible = (b: BranchLink) => clients.has(b.clientId) && (unrestricted.has(b.clientId) || allowedBranches.has(b.branchId));
  return rows
    .filter((d) => d.clientIds.some((id) => clients.has(id)) && (d.branches.length === 0 || d.branches.some(branchVisible)))
    .map((d) => ({
      ...d,
      clientIds: d.clientIds.filter((id) => clients.has(id)),
      requesterIds: d.requesterIds.filter((id) => visibleRequesterIds.has(id)),
      branches: d.branches.filter(branchVisible),
    }));
}
