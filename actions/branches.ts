"use server";

import { listScopedBranches } from "@/queries/registries";
import { updateTag } from "@/lib/cache-invalidate";
import { branchService } from "@/services/branch.service";
import { auditService } from "@/services/audit.service";
import { createBranchSchema, updateBranchSchema } from "@/schemas/branch.schema";
import { registryScopeOf } from "@/lib/registry-scope";
import { requirePermission } from "@/lib/rbac";
import { getRequestContext } from "@/lib/tenant";
import { formatBlockingReferences } from "@/lib/entity-relations";

/** Branches of the user's clients — feeds the branch pickers and filters. */
export async function listAllBranches(opts?: { fresh?: boolean }) {
  const ctx = await getRequestContext();
  return listScopedBranches(ctx.organizationId, registryScopeOf(ctx), opts?.fresh === true);
}

function readCrms(value: FormDataEntryValue | null) {
  if (typeof value !== "string") return undefined;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

function readForm(formData: FormData) {
  return {
    clientId: (formData.get("clientId") as string) || "",
    name: formData.get("name") as string,
    code: (formData.get("code") as string) || undefined,
    color: (formData.get("color") as string) || "#6366f1",
    status: formData.get("status") === "true",
    crms: readCrms(formData.get("crms")),
  };
}

export async function createBranch(formData: FormData) {
  const ctx = await requirePermission("branches", "create");
  const { organizationId } = ctx;
  const parsed = createBranchSchema.safeParse(readForm(formData));
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos", errors: parsed.error.flatten().fieldErrors };
  }
  try {
    const entity = await branchService.create(parsed.data, organizationId, registryScopeOf(ctx));
    await auditService.log({ action: "CREATE", entity: "Branch", entityId: entity.id, newData: { name: entity.name } });
    updateTag("branches");
    return { success: true, data: entity };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function updateBranch(id: string, formData: FormData) {
  const ctx = await requirePermission("branches", "update");
  const { organizationId } = ctx;
  const parsed = updateBranchSchema.safeParse(readForm(formData));
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos", errors: parsed.error.flatten().fieldErrors };
  }
  try {
    const entity = await branchService.update(id, parsed.data, organizationId, registryScopeOf(ctx));
    await auditService.log({ action: "UPDATE", entity: "Branch", entityId: id, newData: { name: entity.name } });
    updateTag("branches");
    return { success: true, data: entity };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function deleteBranch(id: string) {
  const ctx = await requirePermission("branches", "delete");
  const { organizationId } = ctx;
  try {
    await branchService.softDelete(id, organizationId, registryScopeOf(ctx));
    await auditService.log({ action: "DELETE", entity: "Branch", entityId: id });
    updateTag("branches");
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function setBranchStatus(id: string, status: boolean) {
  const ctx = await requirePermission("branches", "update");
  const { organizationId } = ctx;
  try {
    await branchService.setStatus(id, status, organizationId, registryScopeOf(ctx));
    await auditService.log({ action: status ? "ACTIVATE" : "DEACTIVATE", entity: "Branch", entityId: id });
    updateTag("branches");
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function bulkDeleteBranches(ids: string[]) {
  const ctx = await requirePermission("branches", "delete");
  const { organizationId, userId } = ctx;
  try {
    const result = await branchService.bulkSoftDelete(ids, organizationId, registryScopeOf(ctx));
    if (result.deletedIds.length) {
      await auditService.log({
        action: "BULK_DELETE",
        entity: "Branch",
        entityId: result.deletedIds.join(","),
        organizationId,
        userId,
        newData: { count: result.deletedCount },
      });
    }
    if (result.blocked.length) {
      await auditService.logBulkDeleteBlocked("Branch", result.blocked, organizationId, userId);
    }
    updateTag("branches");
    return {
      success: true,
      deletedCount: result.deletedCount,
      blocked: result.blocked.map((b) => ({ id: b.id, reasons: formatBlockingReferences(b.reasons) })),
    };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}
