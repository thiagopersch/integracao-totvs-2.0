"use server"

import { getCachedDepartments, getCachedRequesters } from "@/queries/registries";
import { registryScopeOf } from "@/lib/registry-scope";
import { updateTag } from "@/lib/cache-invalidate";
import { departmentService, scopeDepartmentOptions } from "@/services/department.service";
import { requesterService, scopeRequesterOptions } from "@/services/requester.service";
import { auditService } from "@/services/audit.service";
import { createDepartmentSchema, updateDepartmentSchema } from "@/schemas/department.schema";
import { requirePermission } from "@/lib/rbac";
import { getRequestContext } from "@/lib/tenant";
import { formatBlockingReferences } from "@/lib/entity-relations";
export async function listAllDepartments(opts?: { fresh?: boolean }) {
  const ctx = await getRequestContext();
  const scope = registryScopeOf(ctx);
  const fresh = opts?.fresh === true;
  // The cache holds the whole organization; the user only gets the departments (and the requesters
  // inside them) of their clients/branches. `fresh` skips the cache (demand form).
  const [departments, requesters] = await Promise.all([
    fresh ? departmentService.listAll(ctx.organizationId) : getCachedDepartments(ctx.organizationId),
    fresh ? requesterService.listAll(ctx.organizationId) : getCachedRequesters(ctx.organizationId),
  ]);
  const visibleRequesters = new Set(scopeRequesterOptions(requesters, scope).map((r) => r.id));
  return scopeDepartmentOptions(departments, scope, visibleRequesters);
}

export async function createDepartment(formData: FormData) {
  const ctx = await requirePermission("departments", "create");
  const { organizationId } = ctx;
  const data = {
    name: formData.get("name") as string,
    description: (formData.get("description") as string) || undefined,
    color: (formData.get("color") as string) || "#f59e0b",
    clientIds: formData.getAll("clientIds").map(String).filter(Boolean),
    branchIds: formData.getAll("branchIds").map(String).filter(Boolean),
    requesterIds: formData.getAll("requesterIds").map(String).filter(Boolean),
  };

  const parsed = createDepartmentSchema.safeParse(data);
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos", errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const entity = await departmentService.create(parsed.data, organizationId, registryScopeOf(ctx));
    await auditService.log({ action: "CREATE", entity: "Department", entityId: entity.id, newData: { name: entity.name } });
    updateTag("departments");
    // Requesters carry their department ids in the cached form options.
    updateTag("requesters");
    return { success: true, data: entity };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function updateDepartment(id: string, formData: FormData) {
  const ctx = await requirePermission("departments", "update");
  const { organizationId } = ctx;
  const data = {
    name: formData.get("name") as string,
    description: (formData.get("description") as string) || undefined,
    color: (formData.get("color") as string) || undefined,
    clientIds: formData.getAll("clientIds").map(String).filter(Boolean),
    branchIds: formData.has("branchIds") ? formData.getAll("branchIds").map(String).filter(Boolean) : undefined,
    requesterIds: formData.getAll("requesterIds").map(String).filter(Boolean),
  };

  const parsed = updateDepartmentSchema.safeParse(data);
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos", errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const entity = await departmentService.update(id, parsed.data, organizationId, registryScopeOf(ctx));
    await auditService.log({ action: "UPDATE", entity: "Department", entityId: id, newData: { name: entity.name } });
    updateTag("departments");
    // Requesters carry their department ids in the cached form options.
    updateTag("requesters");
    return { success: true, data: entity };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function deleteDepartment(id: string) {
  const ctx = await requirePermission("departments", "delete");
  const { organizationId } = ctx;
  try {
    await departmentService.softDelete(id, organizationId, registryScopeOf(ctx));
    await auditService.log({ action: "DELETE", entity: "Department", entityId: id });
    updateTag("departments");
    // Requesters carry their department ids in the cached form options.
    updateTag("requesters");
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function bulkDeleteDepartments(ids: string[]) {
  const ctx = await requirePermission("departments", "delete");
  const { organizationId, userId } = ctx;
  try {
    const result = await departmentService.bulkSoftDelete(ids, organizationId, registryScopeOf(ctx));
    if (result.deletedIds.length) {
      await auditService.log({
        action: "BULK_DELETE",
        entity: "Department",
        entityId: result.deletedIds.join(","),
        organizationId,
        userId,
        newData: { count: result.deletedCount },
      });
    }
    if (result.blocked.length) {
      await auditService.logBulkDeleteBlocked("Department", result.blocked, organizationId, userId);
    }
    updateTag("departments");
    // Requesters carry their department ids in the cached form options.
    updateTag("requesters");
    return {
      success: true,
      deletedCount: result.deletedCount,
      blocked: result.blocked.map((b) => ({ id: b.id, reasons: formatBlockingReferences(b.reasons) })),
    };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}
