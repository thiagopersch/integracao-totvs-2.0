"use server"

import { updateTag } from "@/lib/cache-invalidate";
import { dataSourceService } from "@/services/data-source.service";
import { auditService } from "@/services/audit.service";
import { createDataSourceSchema, updateDataSourceSchema } from "@/schemas/data-source.schema";
import { requirePermission } from "@/lib/rbac";
import { formatBlockingReferences } from "@/lib/entity-relations";

function readForm(formData: FormData) {
  return {
    origin: (formData.get("origin") as string | null) ?? undefined,
    categoryId: formData.get("categoryId") as string,
    title: formData.get("title") as string,
    link: (formData.get("link") as string | null) ?? undefined,
    includeChildren: formData.get("includeChildren") !== "false",
    status: formData.get("status") === "true",
  };
}

function invalidate(id?: string) {
  updateTag("dataSources");
  // The AI knowledge base only reads active sources, so any change can alter what it sees.
  updateTag("data-source-knowledge");
  if (id) updateTag(`dataSource-${id}`);
}

export async function createDataSource(formData: FormData) {
  const { organizationId } = await requirePermission("data_sources", "create");
  const parsed = createDataSourceSchema.safeParse(readForm(formData));
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos", errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const entity = await dataSourceService.create(parsed.data, organizationId);
    await auditService.log({
      action: "CREATE",
      entity: "DataSource",
      entityId: entity.id,
      newData: { title: entity.title, link: entity.link },
    });
    invalidate();
    return { success: true, data: entity };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function updateDataSource(id: string, formData: FormData) {
  const { organizationId } = await requirePermission("data_sources", "update");
  const old = await dataSourceService.getById(id, organizationId);
  if (!old) return { success: false, error: "Fonte de dados não encontrada" };
  const form = readForm(formData);
  // A document's address isn't typed by anyone (older clients, like the app, send it back).
  const parsed = updateDataSourceSchema.safeParse(old.origin === "DOCUMENT" ? { ...form, origin: "DOCUMENT", link: undefined } : form);
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos", errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const entity = await dataSourceService.update(id, parsed.data, organizationId);
    await auditService.log({
      action: "UPDATE",
      entity: "DataSource",
      entityId: id,
      oldData: { title: old.title, link: old.link },
      newData: { title: entity.title, link: entity.link },
    });
    invalidate(id);
    return { success: true, data: entity };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function deleteDataSource(id: string) {
  const { organizationId } = await requirePermission("data_sources", "delete");
  try {
    const old = await dataSourceService.getById(id, organizationId);
    await dataSourceService.softDelete(id, organizationId);
    await auditService.log({
      action: "DELETE",
      entity: "DataSource",
      entityId: id,
      oldData: old ? { title: old.title, link: old.link } : undefined,
    });
    invalidate(id);
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function restoreDataSource(id: string) {
  const { organizationId } = await requirePermission("data_sources", "update");
  try {
    await dataSourceService.restore(id, organizationId);
    await auditService.log({ action: "RESTORE", entity: "DataSource", entityId: id });
    invalidate(id);
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function setDataSourceStatus(id: string, status: boolean) {
  const { organizationId } = await requirePermission("data_sources", "update");
  try {
    await dataSourceService.setStatus(id, status, organizationId);
    await auditService.log({ action: status ? "ACTIVATE" : "DEACTIVATE", entity: "DataSource", entityId: id });
    invalidate(id);
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function bulkDeleteDataSources(ids: string[]) {
  const { organizationId, userId } = await requirePermission("data_sources", "delete");
  try {
    const result = await dataSourceService.bulkSoftDelete(ids, organizationId);
    if (result.deletedIds.length) {
      await auditService.log({
        action: "BULK_DELETE",
        entity: "DataSource",
        entityId: result.deletedIds.join(","),
        organizationId,
        userId,
        newData: { count: result.deletedCount },
      });
    }
    if (result.blocked.length) {
      await auditService.logBulkDeleteBlocked("DataSource", result.blocked, organizationId, userId);
    }
    invalidate();
    return {
      success: true,
      deletedCount: result.deletedCount,
      blocked: result.blocked.map((b) => ({ id: b.id, reasons: formatBlockingReferences(b.reasons) })),
    };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function bulkRestoreDataSources(ids: string[]) {
  const { organizationId } = await requirePermission("data_sources", "update");
  try {
    const count = await dataSourceService.bulkRestore(ids, organizationId);
    await auditService.log({ action: "BULK_RESTORE", entity: "DataSource", entityId: ids.join(","), newData: { count } });
    invalidate();
    return { success: true, count };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}
