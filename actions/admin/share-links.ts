"use server";

import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rbac";
import { auditService } from "@/services/audit.service";
import { shareLinkService, type ShareLinkView } from "@/services/share-link.service";
import { createShareLinkSchema, renewShareLinkSchema, updateShareLinkSchema } from "@/schemas/share-link.schema";
import type { ListParams } from "@/types/common";

/**
 * Manager of the share links (see lib/share). Every export is a public POST endpoint, so each one
 * guards first. The secret token is returned to the caller exactly once (create / rotate) and is
 * never written to the audit log: only names, modules and the expiry go there.
 */

const ENTITY = "ClientShareLink";

const auditSnapshot = (link: ShareLinkView) => ({
  name: link.name,
  clientId: link.clientId,
  features: link.features,
  durationPreset: link.durationPreset,
  expiresAt: link.expiresAt?.toISOString() ?? null,
  hasPin: link.hasPin,
});

function firstIssue(error: { issues: { message: string }[] }) {
  return error.issues[0]?.message ?? "Dados inválidos";
}

/** Listing + what the form needs, scoped to the clients the user can see. Not cached (and so no tag to invalidate): the effective status depends on the clock and the access counters change outside any action. */
export async function getShareLinksPageData(params: ListParams) {
  const ctx = await requirePermission("share_links", "read");
  const [links, clients, branches, tbcs] = await Promise.all([
    shareLinkService.list(params, ctx.organizationId, ctx.allowedClientIds),
    prisma.client.findMany({
      where: { organizationId: ctx.organizationId, deletedAt: null, id: { in: ctx.allowedClientIds } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, color: true },
    }),
    prisma.branch.findMany({
      where: { organizationId: ctx.organizationId, deletedAt: null, clientId: { in: ctx.allowedClientIds } },
      orderBy: { name: "asc" },
      select: { id: true, clientId: true, name: true, color: true, status: true },
    }),
    prisma.tbc.findMany({
      where: { organizationId: ctx.organizationId, deletedAt: null, status: true, clientId: { in: ctx.allowedClientIds } },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        clientId: true,
        checklists: { where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } },
      },
    }),
  ]);
  return { links, clients, branches, tbcs };
}

export async function createShareLink(input: unknown) {
  const ctx = await requirePermission("share_links", "create");
  const parsed = createShareLinkSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: firstIssue(parsed.error) };
  try {
    const { link, token } = await shareLinkService.create(parsed.data, ctx);
    await auditService.log({ action: "CREATE", entity: ENTITY, entityId: link.id, newData: auditSnapshot(link) });
    return { success: true as const, id: link.id, token };
  } catch (e) {
    return { success: false as const, error: (e as Error).message };
  }
}

export async function updateShareLink(id: string, input: unknown) {
  const ctx = await requirePermission("share_links", "update");
  const parsed = updateShareLinkSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: firstIssue(parsed.error) };
  try {
    const link = await shareLinkService.update(id, parsed.data, ctx.organizationId, ctx.allowedClientIds);
    await auditService.log({ action: "UPDATE", entity: ENTITY, entityId: id, newData: auditSnapshot(link), notify: false });
    return { success: true as const };
  } catch (e) {
    return { success: false as const, error: (e as Error).message };
  }
}

/** New validity counted from now (also reopens an expired link). */
export async function renewShareLink(id: string, input: unknown) {
  const ctx = await requirePermission("share_links", "update");
  const parsed = renewShareLinkSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: firstIssue(parsed.error) };
  try {
    const link = await shareLinkService.renew(id, parsed.data.duration, ctx.organizationId, ctx.allowedClientIds);
    await auditService.log({ action: "RENEW", entity: ENTITY, entityId: id, newData: auditSnapshot(link), notify: false });
    return { success: true as const };
  } catch (e) {
    return { success: false as const, error: (e as Error).message };
  }
}

/** Reversible pause: the link stops working until it is activated again. */
export async function setShareLinkActive(id: string, isActive: boolean) {
  const ctx = await requirePermission("share_links", "update");
  try {
    const link = await shareLinkService.setActive(id, isActive, ctx.organizationId, ctx.allowedClientIds);
    await auditService.log({
      action: isActive ? "ACTIVATE" : "DEACTIVATE",
      entity: ENTITY,
      entityId: id,
      newData: { name: link.name },
      notify: false,
    });
    return { success: true as const };
  } catch (e) {
    return { success: false as const, error: (e as Error).message };
  }
}

/** Permanent cancellation — the link cannot be reactivated. */
export async function revokeShareLink(id: string) {
  const ctx = await requirePermission("share_links", "revoke");
  try {
    const link = await shareLinkService.revoke(id, ctx);
    await auditService.log({ action: "REVOKE", entity: ENTITY, entityId: id, newData: { name: link.name } });
    return { success: true as const };
  } catch (e) {
    return { success: false as const, error: (e as Error).message };
  }
}

/** Issues a new secret for the same link: the previous URL and every open session stop working. */
export async function rotateShareLink(id: string) {
  const ctx = await requirePermission("share_links", "revoke");
  try {
    const { link, token } = await shareLinkService.rotate(id, ctx.organizationId, ctx.allowedClientIds);
    await auditService.log({ action: "ROTATE", entity: ENTITY, entityId: id, newData: { name: link.name } });
    return { success: true as const, token };
  } catch (e) {
    return { success: false as const, error: (e as Error).message };
  }
}

export async function deleteShareLink(id: string) {
  const ctx = await requirePermission("share_links", "delete");
  try {
    await shareLinkService.remove(id, ctx.organizationId, ctx.allowedClientIds);
    await auditService.log({ action: "DELETE", entity: ENTITY, entityId: id });
    return { success: true as const };
  } catch (e) {
    return { success: false as const, error: (e as Error).message };
  }
}

export async function listShareLinkAccesses(id: string) {
  const ctx = await requirePermission("share_links", "read");
  try {
    const accesses = await shareLinkService.listAccesses(id, ctx.organizationId, ctx.allowedClientIds);
    return {
      success: true as const,
      data: accesses.map((a) => ({
        id: a.id,
        outcome: a.outcome,
        userAgent: a.userAgent,
        createdAt: a.createdAt.toISOString(),
      })),
    };
  } catch (e) {
    return { success: false as const, error: (e as Error).message };
  }
}
