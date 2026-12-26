import { activeFirst } from "@/lib/list-order"
import { prisma } from "@/lib/prisma";
import { safeOrderBy } from "@/lib/sort";
import { assertClientAllowed } from "@/lib/client-access";
import { isAdminScope, listRecordUsers, type RecordUser } from "@/lib/record-access";
import { expiresAtFor } from "@/lib/share/durations";
import { assertBranchesOfClients } from "@/services/branch.service";
import { isShareFeature, parseShareConfig, type ShareLinkConfig } from "@/lib/share/features";
import { getShareLinkStatus, type ShareLinkStatus } from "@/lib/share/status";
import { generatePublicId, generateShareToken, hashPin, hashShareToken } from "@/lib/share/token";
import type { CreateShareLinkInput, UpdateShareLinkInput } from "@/schemas/share-link.schema";
import type { Prisma } from "@/generated/prisma/client";
import type { ListParams } from "@/types/common";

const SORTABLE_FIELDS = new Set(["name", "expiresAt", "lastAccessAt", "accessCount", "createdAt", "isActive"]);
const ACCESS_LIST_LIMIT = 50;
const STATUSES: ShareLinkStatus[] = ["ACTIVE", "PAUSED", "EXPIRED", "REVOKED"];

/**
 * Who is asking. Admins see every link of the organization; everyone else the links of the clients
 * released to them, plus the links an admin released to them one by one (lib/record-access.ts).
 */
export type ShareLinkScope = { organizationId: string; userId: string; role: string; allowedClientIds: string[] };

async function scopeWhere(scope: ShareLinkScope): Promise<Prisma.ClientShareLinkWhereInput> {
  if (isAdminScope(scope)) return {};
  // A released link never widens client access. Wrapped in AND so it never clobbers the status `OR`.
  return { AND: [{ clientId: { in: scope.allowedClientIds } }] };
}

/** Columns the manager may read — never `tokenHash` or `pinHash`. */
const linkSelect = {
  id: true,
  organizationId: true,
  clientId: true,
  createdById: true,
  name: true,
  publicId: true,
  features: true,
  config: true,
  durationPreset: true,
  expiresAt: true,
  isActive: true,
  revokedAt: true,
  lastAccessAt: true,
  accessCount: true,
  createdAt: true,
  updatedAt: true,
  tokenVersion: true,
  pinHash: true,
  client: { select: { id: true, name: true, color: true, image: true } },
} satisfies Prisma.ClientShareLinkSelect;

type LinkRow = Prisma.ClientShareLinkGetPayload<{ select: typeof linkSelect }>;

export type ShareLinkView = {
  id: string;
  clientId: string;
  client: LinkRow["client"];
  name: string;
  publicId: string;
  features: string[];
  config: ShareLinkConfig;
  durationPreset: string | null;
  expiresAt: Date | null;
  isActive: boolean;
  revokedAt: Date | null;
  status: ShareLinkStatus;
  hasPin: boolean;
  lastAccessAt: Date | null;
  accessCount: number;
  createdAt: Date;
};

function toView(row: LinkRow, now = new Date()): ShareLinkView {
  return {
    id: row.id,
    clientId: row.clientId,
    client: row.client,
    name: row.name,
    publicId: row.publicId,
    features: row.features.filter(isShareFeature),
    config: parseShareConfig(row.config),
    durationPreset: row.durationPreset,
    expiresAt: row.expiresAt,
    isActive: row.isActive,
    revokedAt: row.revokedAt,
    status: getShareLinkStatus(row, now),
    hasPin: !!row.pinHash,
    lastAccessAt: row.lastAccessAt,
    accessCount: row.accessCount,
    createdAt: row.createdAt,
  };
}

/** The effective status as a `where` — the stored row has no "expired" flag. */
function statusWhere(status: ShareLinkStatus, now: Date): Prisma.ClientShareLinkWhereInput {
  const notExpired: Prisma.ClientShareLinkWhereInput = { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
  switch (status) {
    case "REVOKED":
      return { revokedAt: { not: null } };
    case "EXPIRED":
      return { revokedAt: null, expiresAt: { lte: now } };
    case "PAUSED":
      return { revokedAt: null, isActive: false, ...notExpired };
    case "ACTIVE":
      return { revokedAt: null, isActive: true, ...notExpired };
  }
}

/** The TBCs and checklists a link names must belong to its client (and the TBCs must be live). */
async function assertConfigScope(config: ShareLinkConfig, clientId: string, organizationId: string) {
  await assertBranchesOfClients(config.branchIds ?? [], [clientId], organizationId);
  if (config.tbcIds.length) {
    const found = await prisma.tbc.count({
      where: { id: { in: config.tbcIds }, clientId, organizationId, deletedAt: null },
    });
    if (found !== new Set(config.tbcIds).size) throw new Error("TBC inválido para este cliente");
  }
  if (config.checklistIds.length) {
    const found = await prisma.tbcChecklist.count({
      where: { id: { in: config.checklistIds }, tbcId: { in: config.tbcIds }, organizationId, deletedAt: null },
    });
    if (found !== new Set(config.checklistIds).size) throw new Error("Checklist inválido para os TBCs selecionados");
  }
}

export const shareLinkService = {
  async list(params: ListParams, scope: ShareLinkScope) {
    const { organizationId } = scope;
    const page = params.page || 1;
    const pageSize = params.pageSize || 10;
    const { clientId, status } = (params.filters ?? {}) as Record<string, string | undefined>;
    const now = new Date();
    const where: Prisma.ClientShareLinkWhereInput = {
      organizationId,
      deletedAt: null,
      ...(await scopeWhere(scope)),
      ...(clientId ? { clientId } : {}),
      ...(params.search ? { name: { contains: params.search, mode: "insensitive" } } : {}),
      ...(STATUSES.includes(status as ShareLinkStatus) ? statusWhere(status as ShareLinkStatus, now) : {}),
    };
    const direction = params.sort?.direction === "asc" ? "asc" : "desc";
    // "client" and "status" are not columns: by the client's name, and (approximately) active links
    // first — revoked last, then paused — since the effective status also depends on the clock.
    const orderBy: Prisma.ClientShareLinkOrderByWithRelationInput | Prisma.ClientShareLinkOrderByWithRelationInput[] =
      params.sort?.field === "client"
        ? { client: { name: direction } }
        : params.sort?.field === "status"
          ? [
              { revokedAt: { sort: direction === "asc" ? "desc" : "asc", nulls: "first" } },
              { isActive: direction === "asc" ? "desc" : "asc" },
            ]
          : params.sort && SORTABLE_FIELDS.has(params.sort.field)
            ? safeOrderBy(params.sort)
            : [{ revokedAt: { sort: "desc", nulls: "first" } }, { isActive: "desc" }, { name: "asc" }];

    const [rows, total] = await Promise.all([
      prisma.clientShareLink.findMany({ where, orderBy: params.sort ? activeFirst("isActive", orderBy, params.sort.field === "status" ? { ...params.sort, field: "isActive" } : params.sort) : orderBy, skip: (page - 1) * pageSize, take: pageSize, select: linkSelect }),
      prisma.clientShareLink.count({ where }),
    ]);
    // Admins see every link, so they also get who reaches each one: its creator, the users it was
    // released to and the users who have its client released.
    let users = new Map<string, RecordUser[]>();
    if (isAdminScope(scope)) {
      const holders = await prisma.userClient.findMany({
        where: { clientId: { in: [...new Set(rows.map((row) => row.clientId))] }, user: { deletedAt: null, memberships: { some: { organizationId } } } },
        select: { clientId: true, userId: true },
      });
      users = await listRecordUsers(
        organizationId,
        "SHARE_LINK",
        rows.map((row) => ({
          id: row.id,
          ownerId: row.createdById,
          extraUserIds: holders.filter((h) => h.clientId === row.clientId).map((h) => h.userId),
        }))
      );
    }
    return {
      data: rows.map((row) => ({ ...toView(row, now), users: users.get(row.id) ?? [] })),
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    };
  },

  /** Scoped lookup: another organization's link, or one of a client the user cannot see, does not exist. */
  async getRow(id: string, scope: ShareLinkScope) {
    const row = await prisma.clientShareLink.findFirst({
      where: { id, organizationId: scope.organizationId, deletedAt: null, ...(await scopeWhere(scope)) },
      select: linkSelect,
    });
    if (!row) throw new Error("Link não encontrado");
    return row;
  },

  /** The token is returned here and nowhere else: only its hash is stored. */
  async create(input: CreateShareLinkInput, ctx: ShareLinkScope) {
    if (!isAdminScope(ctx)) assertClientAllowed(input.clientId, ctx.allowedClientIds);
    const client = await prisma.client.findFirst({
      where: { id: input.clientId, organizationId: ctx.organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!client) throw new Error("Cliente não encontrado");
    await assertConfigScope(input.config, input.clientId, ctx.organizationId);

    const token = generateShareToken();
    const row = await prisma.clientShareLink.create({
      data: {
        organizationId: ctx.organizationId,
        clientId: input.clientId,
        name: input.name,
        publicId: generatePublicId(),
        tokenHash: hashShareToken(token),
        features: input.features,
        config: input.config,
        durationPreset: input.duration,
        expiresAt: expiresAtFor(input.duration),
        pinHash: input.pin ? await hashPin(input.pin) : null,
        createdById: ctx.userId,
      },
      select: linkSelect,
    });
    return { link: toView(row), token };
  },

  async update(id: string, input: UpdateShareLinkInput, scope: ShareLinkScope) {
    const { organizationId } = scope;
    const existing = await this.getRow(id, scope);
    if (existing.revokedAt) throw new Error("Link revogado não pode ser editado");
    await assertConfigScope(input.config, existing.clientId, organizationId);
    const pinHash = input.removePin ? null : input.pin ? await hashPin(input.pin) : undefined;
    const row = await prisma.clientShareLink.update({
      where: { id },
      data: {
        name: input.name,
        features: input.features,
        // A client that does not send the filiais (older mobile app) must not lift the restriction.
        config: { ...input.config, branchIds: input.config.branchIds ?? parseShareConfig(existing.config).branchIds ?? [] },
        ...(pinHash !== undefined ? { pinHash, pinFailedCount: 0, pinLockedUntil: null } : {}),
        // Changing the code invalidates sessions opened with the old one.
        ...(pinHash !== undefined ? { tokenVersion: { increment: 1 } } : {}),
      },
      select: linkSelect,
    });
    return toView(row);
  },

  /** Counts the new validity from now — also reopens an expired link. */
  async renew(id: string, duration: string, scope: ShareLinkScope) {
    const existing = await this.getRow(id, scope);
    if (existing.revokedAt) throw new Error("Link revogado não pode ser renovado");
    const row = await prisma.clientShareLink.update({
      where: { id },
      data: { durationPreset: duration, expiresAt: expiresAtFor(duration) },
      select: linkSelect,
    });
    return toView(row);
  },

  async setActive(id: string, isActive: boolean, scope: ShareLinkScope) {
    const existing = await this.getRow(id, scope);
    if (existing.revokedAt) throw new Error("Link revogado não pode ser reativado");
    const row = await prisma.clientShareLink.update({ where: { id }, data: { isActive }, select: linkSelect });
    return toView(row);
  },

  /** Permanent cancellation. Idempotent. */
  async revoke(id: string, ctx: ShareLinkScope) {
    const existing = await this.getRow(id, ctx);
    if (existing.revokedAt) return toView(existing);
    const row = await prisma.clientShareLink.update({
      where: { id },
      data: { revokedAt: new Date(), revokedById: ctx.userId, isActive: false },
      select: linkSelect,
    });
    return toView(row);
  },

  /** New secret for the same link: the old URL and every open session stop working at once. */
  async rotate(id: string, scope: ShareLinkScope) {
    const existing = await this.getRow(id, scope);
    if (existing.revokedAt) throw new Error("Link revogado não pode gerar novo link");
    const token = generateShareToken();
    const row = await prisma.clientShareLink.update({
      where: { id },
      data: {
        tokenHash: hashShareToken(token),
        tokenVersion: { increment: 1 },
        pinFailedCount: 0,
        pinLockedUntil: null,
      },
      select: linkSelect,
    });
    return { link: toView(row), token };
  },

  async remove(id: string, scope: ShareLinkScope) {
    await this.getRow(id, scope);
    await prisma.clientShareLink.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
  },

  async listAccesses(id: string, scope: ShareLinkScope) {
    await this.getRow(id, scope);
    return prisma.clientShareLinkAccess.findMany({
      where: { linkId: id, organizationId: scope.organizationId },
      orderBy: { createdAt: "desc" },
      take: ACCESS_LIST_LIMIT,
      select: { id: true, outcome: true, userAgent: true, createdAt: true },
    });
  },
};
