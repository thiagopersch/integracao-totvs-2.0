"use server"

import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rbac";
import { assertClientListScope } from "@/lib/client-scope";
import { assertBranchesOfClients } from "@/services/branch.service";
import { hasPermission } from "@/lib/permissions";
import { isAdminScope } from "@/lib/record-access";
import { auditService } from "@/services/audit.service";
import { demandSheetSyncService } from "@/services/demand-sheet-sync.service";
import { googleSettingsService } from "@/services/google-settings.service";
import { demandSheetSyncSchema, sheetSyncReferenceSchema } from "@/schemas/demand-sheet-sync.schema";
import type { ListParams } from "@/types/common";

function parse(input: unknown) {
  const parsed = demandSheetSyncSchema.safeParse(input);
  return parsed.success
    ? { data: parsed.data, error: null }
    : { data: null, error: parsed.error.issues[0]?.message ?? "Dados inválidos" };
}

export async function getSheetSyncsPageData(params: ListParams) {
  const ctx = await requirePermission("sheet_syncs", "read");
  // Not cached: scheduled and demand-triggered runs change the status columns outside any action.
  const [syncs, clients, branches, analysts, settings] = await Promise.all([
    demandSheetSyncService.list(params, ctx),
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
    prisma.analyst.findMany({
      where: { organizationId: ctx.organizationId, deletedAt: null, status: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    googleSettingsService.get(ctx.organizationId),
  ]);
  // Admins see every sync: resolve the names of clients the admin was not released (display only).
  const isAdmin = isAdminScope(ctx);
  const outside = isAdmin ? [...new Set(syncs.data.flatMap((s) => s.clientIds))].filter((id) => !ctx.allowedClientIds.includes(id)) : [];
  const extraClients = outside.length
    ? await prisma.client.findMany({ where: { organizationId: ctx.organizationId, id: { in: outside } }, select: { id: true, name: true } })
    : [];
  return {
    isAdmin,
    extraClients,
    syncs,
    clients,
    branches,
    analysts,
    // Everyone who sees the page needs the e-mail to share the spreadsheet with; the key never leaves the server.
    google: settings ? { serviceAccountEmail: settings.serviceAccountEmail, enabled: settings.enabled } : null,
    canManageGoogle: hasPermission(ctx.permissions, "integrations", "execute"),
  };
}

export async function createSheetSync(input: unknown) {
  const ctx = await requirePermission("sheet_syncs", "create");
  const { data, error } = parse(input);
  if (!data) return { success: false, error };
  try {
    await assertClientListScope(data.clientIds, ctx);
    await assertBranchesOfClients(data.branchIds ?? [], data.clientIds.length ? data.clientIds : ctx.allowedClientIds, ctx.organizationId);
    const entity = await demandSheetSyncService.create(data, ctx);
    await auditService.log({
      action: "CREATE",
      entity: "DemandSheetSync",
      entityId: entity.id,
      newData: { name: entity.name, spreadsheetId: entity.spreadsheetId, schedule: entity.schedule },
    });
    return { success: true, id: entity.id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function updateSheetSync(id: string, input: unknown) {
  const ctx = await requirePermission("sheet_syncs", "update");
  const { data, error } = parse(input);
  if (!data) return { success: false, error };
  try {
    await assertClientListScope(data.clientIds, ctx);
    await assertBranchesOfClients(data.branchIds ?? [], data.clientIds.length ? data.clientIds : ctx.allowedClientIds, ctx.organizationId);
    const entity = await demandSheetSyncService.update(id, data, ctx);
    await auditService.log({
      action: "UPDATE",
      entity: "DemandSheetSync",
      entityId: id,
      newData: { name: entity.name, spreadsheetId: entity.spreadsheetId, schedule: entity.schedule },
    });
    return { success: true, id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function setSheetSyncActive(id: string, isActive: boolean) {
  const ctx = await requirePermission("sheet_syncs", "update");
  try {
    const entity = await demandSheetSyncService.setActive(id, isActive, ctx);
    await auditService.log({
      action: isActive ? "ACTIVATE" : "DEACTIVATE",
      entity: "DemandSheetSync",
      entityId: id,
      newData: { name: entity.name },
    });
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function deleteSheetSync(id: string) {
  const ctx = await requirePermission("sheet_syncs", "delete");
  try {
    await demandSheetSyncService.remove(id, ctx);
    await auditService.log({ action: "DELETE", entity: "DemandSheetSync", entityId: id });
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function bulkDeleteSheetSyncs(ids: string[]) {
  const ctx = await requirePermission("sheet_syncs", "delete");
  try {
    const deletedIds = await demandSheetSyncService.removeMany(ids, ctx);
    if (deletedIds.length) {
      await auditService.log({
        action: "BULK_DELETE",
        entity: "DemandSheetSync",
        entityId: deletedIds.join(","),
        newData: { count: deletedIds.length },
      });
    }
    return { success: true, deletedCount: deletedIds.length, blocked: [] };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function runSheetSyncNow(id: string, reference: { year: number; month: number }) {
  const ctx = await requirePermission("sheet_syncs", "execute");
  const parsed = sheetSyncReferenceSchema.safeParse(reference);
  if (!parsed.success) {
    return { success: false, status: "FAILED" as const, message: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  }
  try {
    // Only the sync's creator (or an admin) can run it by hand.
    if (!(await demandSheetSyncService.getOwned(id, ctx))) throw new Error("Planilha não encontrada");
    const result = await demandSheetSyncService.run(id, ctx.organizationId, {
      trigger: "manual",
      userId: ctx.userId,
      reference: parsed.data,
    });
    return { success: result.status === "SUCCESS", ...result };
  } catch (e) {
    return { success: false, status: "FAILED" as const, message: (e as Error).message };
  }
}
