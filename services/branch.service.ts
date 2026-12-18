import { prisma } from "@/lib/prisma";
import { BaseRepository } from "@/repositories/base.repository";
import { assertClientAllowed, branchScopeWhere } from "@/lib/client-access";
import type { RegistryScope } from "@/lib/registry-scope";
import type { CreateBranchInput, UpdateBranchInput } from "@/schemas/branch.schema";
import type { Branch, Prisma } from "@/generated/prisma/client";
import type { BranchOption } from "@/lib/branches";
import type { SortParams } from "@/types/common";

const listInclude = {
  client: { select: { id: true, name: true, color: true } },
} satisfies Prisma.BranchInclude;

export type BranchWithClient = Prisma.BranchGetPayload<{ include: typeof listInclude }>;

class BranchRepository extends BaseRepository<Branch> {
  constructor() {
    super(prisma.branch, ["name", "code"], "branches", "Branch");
  }

  protected override listInclude() {
    return listInclude;
  }

  protected override defaultOrderBy() {
    return { name: "asc" as const };
  }

  protected override orderByFor(sort: SortParams) {
    if (sort.field === "client") return { client: { name: sort.direction === "desc" ? "desc" : "asc" } };
    return super.orderByFor(sort);
  }

  // Links with setores/solicitantes are dropped from the options when the branch is deleted.
  protected override ownedModels() {
    return ["DepartmentBranch", "RequesterBranch"];
  }
}

export const branchRepository = new BranchRepository();

async function assertUniqueName(clientId: string, name: string, exceptId?: string) {
  const clash = await prisma.branch.findFirst({
    where: { clientId, deletedAt: null, name: { equals: name, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  if (clash) throw new Error("Já existe uma filial com este nome neste cliente");
}

async function findAllowed(id: string, organizationId: string, scope: RegistryScope) {
  const branch = await prisma.branch.findFirst({
    where: { id, organizationId, deletedAt: null, clientId: { in: scope.allowedClientIds }, ...branchScopeWhere(scope) },
  });
  if (!branch) throw new Error("Filial não encontrada");
  return branch;
}

/** Every branch must be of one of the chosen clients; returns the de-duplicated ids. */
export async function assertBranchesOfClients(ids: string[], clientIds: string[], organizationId: string) {
  const branchIds = [...new Set(ids)];
  if (!branchIds.length) return branchIds;
  const count = await prisma.branch.count({ where: { id: { in: branchIds }, organizationId, clientId: { in: clientIds }, deletedAt: null } });
  if (count !== branchIds.length) throw new Error("Há filiais que não pertencem aos clientes selecionados");
  return branchIds;
}

/** Ids of every branch of the clients — used to drop links to branches of clients no longer chosen. */
export async function branchIdsOfClients(clientIds: string[]) {
  const rows = await prisma.branch.findMany({ where: { clientId: { in: clientIds } }, select: { id: true } });
  return rows.map((r) => r.id);
}

export const branchService = {
  async list(
    params: Parameters<typeof branchRepository.findAll>[0],
    organizationId: string,
    scope: RegistryScope,
    clientIds: string[] = [],
  ) {
    const scoped = clientIds.length ? clientIds.filter((id) => scope.allowedClientIds.includes(id)) : scope.allowedClientIds;
    // `AND` (not `OR`) so the branch scope never collides with the search clause the repository builds.
    return branchRepository.findAll(params, organizationId, { clientId: { in: scoped }, AND: [branchScopeWhere(scope)] }) as Promise<{
      data: BranchWithClient[];
      meta: Awaited<ReturnType<typeof branchRepository.findAll>>["meta"];
    }>;
  },

  /** Every live branch of the organization; callers narrow to the user's clients. */
  async listAll(organizationId: string): Promise<(BranchOption & { updatedAt: Date })[]> {
    return prisma.branch.findMany({
      where: { organizationId, deletedAt: null },
      orderBy: { name: "asc" },
      select: { id: true, clientId: true, name: true, color: true, status: true, updatedAt: true },
    });
  },

  async create(input: CreateBranchInput, organizationId: string, scope: RegistryScope) {
    assertClientAllowed(input.clientId, scope.allowedClientIds);
    // Released only to specific branches of this client: a new one would be invisible to the creator.
    if (!scope.unrestrictedBranchClientIds.includes(input.clientId)) {
      throw new Error("Você tem acesso apenas a filiais específicas deste cliente e não pode criar novas");
    }
    const client = await prisma.client.findFirst({ where: { id: input.clientId, organizationId, deletedAt: null }, select: { id: true } });
    if (!client) throw new Error("Cliente não encontrado");
    await assertUniqueName(input.clientId, input.name);
    return prisma.branch.create({ data: { ...input, code: input.code || null, organizationId } });
  },

  async update(id: string, input: UpdateBranchInput, organizationId: string, scope: RegistryScope) {
    const current = await findAllowed(id, organizationId, scope);
    await assertUniqueName(current.clientId, input.name, id);
    return prisma.branch.update({
      where: { id, organizationId },
      data: { name: input.name, code: input.code || null, color: input.color, status: input.status },
    });
  },

  async softDelete(id: string, organizationId: string, scope: RegistryScope) {
    await findAllowed(id, organizationId, scope);
    return branchRepository.softDelete(id, organizationId);
  },

  async setStatus(id: string, status: boolean, organizationId: string, scope: RegistryScope) {
    await findAllowed(id, organizationId, scope);
    return branchRepository.setStatus(id, status, organizationId);
  },

  async bulkSoftDelete(ids: string[], organizationId: string, scope: RegistryScope) {
    const rows = await prisma.branch.findMany({
      where: { id: { in: ids }, organizationId, clientId: { in: scope.allowedClientIds }, ...branchScopeWhere(scope) },
      select: { id: true },
    });
    return branchRepository.bulkSoftDelete(rows.map((r) => r.id), organizationId);
  },
};

/** Saved filter branches that still belong to the chosen clients (no client chosen = all of them). */
export async function keptBranchIds(saved: string[], clientIds: string[]) {
  if (!saved.length || !clientIds.length) return saved;
  const allowed = new Set(await branchIdsOfClients(clientIds));
  return saved.filter((id) => allowed.has(id));
}
