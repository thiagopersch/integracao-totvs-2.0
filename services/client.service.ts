import { prisma } from "@/lib/prisma";
import { BaseRepository } from "@/repositories/base.repository";
import type { CreateClientInput, UpdateClientInput } from "@/schemas/client.schema";
import type { Client } from "@/generated/prisma/client";
import type { ListParams } from "@/types/common";
import { ENTITY_LABELS, type BlockingReference } from "@/lib/entity-labels";

class ClientRepository extends BaseRepository<Client> {
  constructor() {
    super(prisma.client, ["name", "legalName", "linkCrm", "document", "email"], "clients", "Client");
  }

  protected override relationSearchClauses(search: string) {
    const match = { contains: search, mode: "insensitive" as const };
    return [
      { branches: { some: { name: match, deletedAt: null } } },
      { requesterClients: { some: { requester: { name: match, deletedAt: null } } } },
    ];
  }

  async buildWhere(input: ListParams & { status?: boolean }, organizationId?: string) {
    const { hasImage, ...restFilters } = input.filters ?? {};
    const where = await super.buildWhere({ ...input, filters: restFilters }, organizationId);
    if (hasImage === "true") where.image = { not: null };
    else if (hasImage === "false") where.image = null;
    return where;
  }

  protected defaultOrderBy() {
    return [{ favorite: "desc" as const }, { name: "asc" as const }];
  }

  // Department links are checked below so a soft-deleted department doesn't keep blocking.
  protected override ownedModels() {
    // Share links die with their client (access is cut by getShareContext) — they never block its deletion.
    return ["DepartmentClient", "ClientShareLink", "CalendarEventLink"];
  }

  protected override async extraBlockingReferences(id: string): Promise<BlockingReference[]> {
    const count = await prisma.departmentClient.count({ where: { clientId: id, department: { deletedAt: null } } });
    return count > 0 ? [{ model: "DepartmentClient", label: ENTITY_LABELS.DepartmentClient, field: "clientId", count }] : [];
  }
}

export const clientRepository = new ClientRepository();

export const clientService = {
  async list(
    params: Parameters<typeof clientRepository.findAll>[0],
    organizationId: string,
    allowedClientIds: string[],
    links: { branchIds?: string[]; requesterIds?: string[] } = {},
  ) {
    return clientRepository.findAll(params, organizationId, {
      id: { in: allowedClientIds },
      ...(links.branchIds?.length ? { branches: { some: { id: { in: links.branchIds }, deletedAt: null } } } : {}),
      ...(links.requesterIds?.length ? { requesterClients: { some: { requesterId: { in: links.requesterIds } } } } : {}),
    });
  },

  /**
   * Bypasses the caller's own client scope — only for the "assign clients to a user" picker,
   * gated by the "users:update" permission instead. A user restricted to 2 clients must still be
   * able to grant OTHER users access to any client in the org, not just their own.
   */
  async listAllUnrestricted(organizationId: string) {
    const clients = await clientRepository.listAll(organizationId);
    // DB collation ordering isn't guaranteed case-insensitive — sort here so "abc" and "ABC" interleave.
    return clients.sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" }));
  },

  async listActiveWithTbc(organizationId: string, allowedClientIds: string[]) {
    return prisma.client.findMany({
      where: { deletedAt: null, status: true, organizationId, id: { in: allowedClientIds }, tbcs: { some: { deletedAt: null } } },
      orderBy: { name: "asc" },
    });
  },

  async getById(id: string, organizationId: string, allowedClientIds: string[]) {
    if (!allowedClientIds.includes(id)) return null;
    return clientRepository.findById(id, organizationId);
  },

  async create(input: CreateClientInput, organizationId: string, userId: string) {
    if (input.linkCrm) {
      const existing = await prisma.client.findFirst({ where: { linkCrm: input.linkCrm, organizationId } });
      if (existing) {
        throw new Error("Link CRM já cadastrado");
      }
    }
    const entity = await clientRepository.create({ ...input, organizationId });
    await prisma.$transaction([
      prisma.userClient.create({ data: { userId, clientId: entity.id } }),
      // Bumps the access stamp: the creator sees the new client on their next request.
      prisma.user.update({ where: { id: userId }, data: { updatedAt: new Date() } }),
    ]);
    return entity;
  },

  async update(id: string, input: UpdateClientInput, organizationId: string, allowedClientIds: string[]) {
    if (!allowedClientIds.includes(id)) throw new Error("Cliente não encontrado ou fora do seu escopo de acesso");
    if (input.linkCrm) {
      const existing = await prisma.client.findFirst({
        where: { linkCrm: input.linkCrm, organizationId, id: { not: id } },
      });
      if (existing) {
        throw new Error("Link CRM já cadastrado");
      }
    }
    return clientRepository.update(id, input, organizationId);
  },

  async softDelete(id: string, organizationId: string, allowedClientIds: string[]) {
    if (!allowedClientIds.includes(id)) throw new Error("Cliente não encontrado ou fora do seu escopo de acesso");
    return clientRepository.softDelete(id, organizationId);
  },

  async setStatus(id: string, status: boolean, organizationId: string, allowedClientIds: string[]) {
    if (!allowedClientIds.includes(id)) throw new Error("Cliente não encontrado ou fora do seu escopo de acesso");
    return clientRepository.setStatus(id, status, organizationId);
  },

  async restore(id: string, organizationId: string, allowedClientIds: string[]) {
    if (!allowedClientIds.includes(id)) throw new Error("Cliente não encontrado ou fora do seu escopo de acesso");
    return clientRepository.restore(id, organizationId);
  },

  async bulkSoftDelete(ids: string[], organizationId: string, allowedClientIds: string[]) {
    const allowedSet = new Set(allowedClientIds);
    return clientRepository.bulkSoftDelete(ids.filter((id) => allowedSet.has(id)), organizationId);
  },

  async bulkRestore(ids: string[], organizationId: string, allowedClientIds: string[]) {
    const allowedSet = new Set(allowedClientIds);
    return clientRepository.bulkRestore(ids.filter((id) => allowedSet.has(id)), organizationId);
  },
};
