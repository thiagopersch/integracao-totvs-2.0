"use server"

import { updateTag } from "@/lib/cache-invalidate";
import { dataSourceCategoryService } from "@/services/data-source-category.service";
import { auditService } from "@/services/audit.service";
import { createDataSourceCategorySchema, updateDataSourceCategorySchema } from "@/schemas/data-source-category.schema";
import { requirePermission } from "@/lib/rbac";
import { formatBlockingReferences } from "@/lib/entity-relations";

function readForm(formData: FormData) {
  return {
    name: formData.get("name") as string,
    description: (formData.get("description") as string) || undefined,
    status: formData.get("status") === "true",
  };
}

function invalidate(id?: string) {
  updateTag("dataSourceCategories");
  // Category name/status feed the AI knowledge base and the source lists.
  updateTag("dataSources");
  updateTag("data-source-knowledge");
  if (id) updateTag(`dataSourceCategory-${id}`);
}

export async function createDataSourceCategory(formData: FormData) {
  const { organizationId } = await requirePermission("data_source_categories", "create");
  const parsed = createDataSourceCategorySchema.safeParse(readForm(formData));
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos", errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const entity = await dataSourceCategoryService.create(parsed.data, organizationId);
    await auditService.log({ action: "CREATE", entity: "DataSourceCategory", entityId: entity.id, newData: { name: entity.name } });
    invalidate();
    return { success: true, data: entity };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function updateDataSourceCategory(id: string, formData: FormData) {
  const { organizationId } = await requirePermission("data_source_categories", "update");
  const parsed = updateDataSourceCategorySchema.safeParse(readForm(formData));
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos", errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const old = await dataSourceCategoryService.getById(id, organizationId);
    const entity = await dataSourceCategoryService.update(id, parsed.data, organizationId);
    await auditService.log({
      action: "UPDATE",
      entity: "DataSourceCategory",
      entityId: id,
      oldData: old ? { name: old.name } : undefined,
      newData: { name: entity.name },
    });
    invalidate(id);
    return { success: true, data: entity };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function deleteDataSourceCategory(id: string) {
  const { organizationId } = await requirePermission("data_source_categories", "delete");
  try {
    const old = await dataSourceCategoryService.getById(id, organizationId);
    await dataSourceCategoryService.softDelete(id, organizationId);
    await auditService.log({
      action: "DELETE",
      entity: "DataSourceCategory",
      entityId: id,
      oldData: old ? { name: old.name } : undefined,
    });
    invalidate(id);
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function restoreDataSourceCategory(id: string) {
  const { organizationId } = await requirePermission("data_source_categories", "update");
  try {
    await dataSourceCategoryService.restore(id, organizationId);
    await auditService.log({ action: "RESTORE", entity: "DataSourceCategory", entityId: id });
    invalidate(id);
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function setDataSourceCategoryStatus(id: string, status: boolean) {
  const { organizationId } = await requirePermission("data_source_categories", "update");
  try {
    await dataSourceCategoryService.setStatus(id, status, organizationId);
    await auditService.log({ action: status ? "ACTIVATE" : "DEACTIVATE", entity: "DataSourceCategory", entityId: id });
    invalidate(id);
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function bulkDeleteDataSourceCategories(ids: string[]) {
  const { organizationId, userId } = await requirePermission("data_source_categories", "delete");
  try {
    const result = await dataSourceCategoryService.bulkSoftDelete(ids, organizationId);
    if (result.deletedIds.length) {
      await auditService.log({
        action: "BULK_DELETE",
        entity: "DataSourceCategory",
        entityId: result.deletedIds.join(","),
        organizationId,
        userId,
        newData: { count: result.deletedCount },
      });
    }
    if (result.blocked.length) {
      await auditService.logBulkDeleteBlocked("DataSourceCategory", result.blocked, organizationId, userId);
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

export async function bulkRestoreDataSourceCategories(ids: string[]) {
  const { organizationId } = await requirePermission("data_source_categories", "update");
  try {
    const count = await dataSourceCategoryService.bulkRestore(ids, organizationId);
    await auditService.log({ action: "BULK_RESTORE", entity: "DataSourceCategory", entityId: ids.join(","), newData: { count } });
    invalidate();
    return { success: true, count };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}
