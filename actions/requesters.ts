"use server"

import { getCachedRequesters } from "@/queries/registries";
import { registryScopeOf } from "@/lib/registry-scope";
import { updateTag } from "@/lib/cache-invalidate";
import { requesterService, scopeRequesterOptions } from "@/services/requester.service";
import { auditService } from "@/services/audit.service";
import { createRequesterSchema, updateRequesterSchema } from "@/schemas/requester.schema";
import { requirePermission } from "@/lib/rbac";
import { getRequestContext } from "@/lib/tenant";
import { formatBlockingReferences } from "@/lib/entity-relations";
export async function listAllRequesters(opts?: { fresh?: boolean }) {
  const ctx = await getRequestContext();
  // The cache holds the whole organization; the user only gets the requesters of their clients/branches.
  const all = opts?.fresh === true ? await requesterService.listAll(ctx.organizationId) : await getCachedRequesters(ctx.organizationId);
  return scopeRequesterOptions(all, registryScopeOf(ctx));
}

export async function createRequester(formData: FormData) {
  const ctx = await requirePermission("requesters", "create");
  const { organizationId } = ctx;
  const data = {
    name: formData.get("name") as string,
    email: (formData.get("email") as string) || "",
    phone: (formData.get("phone") as string) || "",
    status: formData.get("status") === "true",
    color: (formData.get("color") as string) || "#0ea5e9",
    clientIds: formData.getAll("clientIds").map(String).filter(Boolean),
    branchIds: formData.getAll("branchIds").map(String).filter(Boolean),
  };

  const parsed = createRequesterSchema.safeParse(data);
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos", errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const entity = await requesterService.create(parsed.data, organizationId, registryScopeOf(ctx));
    await auditService.log({ action: "CREATE", entity: "Requester", entityId: entity.id, newData: { name: entity.name } });
    updateTag("requesters");
    updateTag("departments");
    return { success: true, data: entity };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function updateRequester(id: string, formData: FormData) {
  const ctx = await requirePermission("requesters", "update");
  const { organizationId } = ctx;
  const data = {
    name: formData.get("name") as string,
    email: (formData.get("email") as string) || "",
    phone: (formData.get("phone") as string) || "",
    status: formData.get("status") === "true",
    color: (formData.get("color") as string) || undefined,
    clientIds: formData.getAll("clientIds").map(String).filter(Boolean),
    branchIds: formData.has("branchIds") ? formData.getAll("branchIds").map(String).filter(Boolean) : undefined,
  };

  const parsed = updateRequesterSchema.safeParse(data);
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos", errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const entity = await requesterService.update(id, parsed.data, organizationId, registryScopeOf(ctx));
    await auditService.log({ action: "UPDATE", entity: "Requester", entityId: id, newData: { name: entity.name } });
    updateTag("requesters");
    // A client change may drop the requester's links to the previous client's departments.
    updateTag("departments");
    return { success: true, data: entity };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function deleteRequester(id: string) {
  const ctx = await requirePermission("requesters", "delete");
  const { organizationId } = ctx;
  try {
    await requesterService.softDelete(id, organizationId, registryScopeOf(ctx));
    await auditService.log({ action: "DELETE", entity: "Requester", entityId: id });
    updateTag("requesters");
    updateTag("departments");
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function setRequesterStatus(id: string, status: boolean) {
  const ctx = await requirePermission("requesters", "update");
  const { organizationId } = ctx;
  try {
    await requesterService.setStatus(id, status, organizationId, registryScopeOf(ctx));
    await auditService.log({ action: status ? "ACTIVATE" : "DEACTIVATE", entity: "Requester", entityId: id });
    updateTag("requesters");
    updateTag("departments");
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function bulkDeleteRequesters(ids: string[]) {
  const ctx = await requirePermission("requesters", "delete");
  const { organizationId, userId } = ctx;
  try {
    const result = await requesterService.bulkSoftDelete(ids, organizationId, registryScopeOf(ctx));
    if (result.deletedIds.length) {
      await auditService.log({
        action: "BULK_DELETE",
        entity: "Requester",
        entityId: result.deletedIds.join(","),
        organizationId,
        userId,
        newData: { count: result.deletedCount },
      });
    }
    if (result.blocked.length) {
      await auditService.logBulkDeleteBlocked("Requester", result.blocked, organizationId, userId);
    }
    updateTag("requesters");
    updateTag("departments");
    return {
      success: true,
      deletedCount: result.deletedCount,
      blocked: result.blocked.map((b) => ({ id: b.id, reasons: formatBlockingReferences(b.reasons) })),
    };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}
