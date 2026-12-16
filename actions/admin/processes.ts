"use server"

import { updateTag } from "@/lib/cache-invalidate";
import { processService } from "@/services/process.service";
import { auditService } from "@/services/audit.service";
import { soapService, type WsName } from "@/services/soap.service";
import { soapEndpointService } from "@/services/soap-endpoint.service";
import { tbcService } from "@/services/tbc.service";
import { isProcessSchemaResponse } from "@/utils/process-validation";
import { createProcessSchema, updateProcessSchema } from "@/schemas/process.schema";
import { requireAnyPermission, requirePermission } from "@/lib/rbac";
import { getRequestContext } from "@/lib/tenant";
import { formatBlockingReferences } from "@/lib/entity-relations";
import { escapeXml } from "@/utils/soap-envelope";
import type { SoapMethod } from "@/generated/prisma/client";

export async function listAllProcesses() {
  const { organizationId } = await getRequestContext();
  return processService.listAll(organizationId);
}

export async function createProcess(formData: FormData) {
  const { organizationId } = await requirePermission("processes", "create");
  const data = {
    code: formData.get("code") as string,
    nameAlternative: formData.get("nameAlternative") as string,
    name: formData.get("name") as string,
  };

  const parsed = createProcessSchema.safeParse(data);
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos", errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const entity = await processService.create(parsed.data, organizationId);
    await auditService.log({
      action: "CREATE",
      entity: "Process",
      entityId: entity.id,
      newData: { code: entity.code, name: entity.name },
    });
    updateTag("processes");
    return { success: true, data: entity };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function updateProcess(id: string, formData: FormData) {
  const { organizationId } = await requirePermission("processes", "update");
  const data = {
    code: formData.get("code") as string,
    nameAlternative: formData.get("nameAlternative") as string,
    name: formData.get("name") as string,
  };

  const parsed = updateProcessSchema.safeParse(data);
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos", errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const old = await processService.getById(id, organizationId);
    const entity = await processService.update(id, parsed.data, organizationId);
    await auditService.log({
      action: "UPDATE",
      entity: "Process",
      entityId: id,
      oldData: old ? { code: old.code, name: old.name } : undefined,
      newData: { code: entity.code, name: entity.name },
    });
    updateTag("processes");
    updateTag(`process-${id}`);
    return { success: true, data: entity };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function deleteProcess(id: string) {
  const { organizationId } = await requirePermission("processes", "delete");
  try {
    const old = await processService.getById(id, organizationId);
    await processService.softDelete(id, organizationId);
    await auditService.log({
      action: "DELETE",
      entity: "Process",
      entityId: id,
      oldData: old ? { code: old.code, name: old.name } : undefined,
    });
    updateTag("processes");
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function restoreProcess(id: string) {
  const { organizationId } = await requirePermission("processes", "update");
  try {
    await processService.restore(id, organizationId);
    await auditService.log({ action: "RESTORE", entity: "Process", entityId: id });
    updateTag("processes");
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function bulkDeleteProcesses(ids: string[]) {
  const { organizationId, userId } = await requirePermission("processes", "delete");
  try {
    const result = await processService.bulkSoftDelete(ids, organizationId);
    if (result.deletedIds.length) {
      await auditService.log({
        action: "BULK_DELETE",
        entity: "Process",
        entityId: result.deletedIds.join(","),
        organizationId,
        userId,
        newData: { count: result.deletedCount },
      });
    }
    if (result.blocked.length) {
      await auditService.logBulkDeleteBlocked("Process", result.blocked, organizationId, userId);
    }
    updateTag("processes");
    return {
      success: true,
      deletedCount: result.deletedCount,
      blocked: result.blocked.map((b) => ({ id: b.id, reasons: formatBlockingReferences(b.reasons) })),
    };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

/** Checks a process code against a real TBC (GetSchema) before the CRUD form saves it. */
export async function validateProcessCode(tbcId: string, code: string) {
  const { organizationId, allowedClientIds } = await requireAnyPermission([
    ["processes", "create"],
    ["processes", "update"],
  ]);

  if (!tbcId) return { success: false, valid: false, error: "Selecione um TBC para validar" };
  if (!code?.trim()) return { success: false, valid: false, error: "Informe o código do processo" };

  try {
    const tbc = await tbcService.getCredentialsForRequest(tbcId, organizationId, allowedClientIds);
    const endpointType = await soapEndpointService.getActiveTypeByKey("process");
    const endpointMethod = await soapEndpointService.getActiveMethodByKey(endpointType.id, "GETSCHEMA");

    const result = await soapService.execute(
      {
        tbc,
        wsName: endpointType.suffix as WsName,
        method: endpointMethod.method as SoapMethod,
        xml: `<GetSchema><ProcessServerName>${escapeXml(code.trim())}</ProcessServerName></GetSchema>`,
      },
      organizationId
    );

    updateTag("dashboard");
    return { success: true, valid: isProcessSchemaResponse(result.xmlResponse) };
  } catch (error) {
    updateTag("dashboard");
    return { success: false, valid: false, error: (error as Error).message };
  }
}

export async function bulkRestoreProcesses(ids: string[]) {
  const { organizationId } = await requirePermission("processes", "update");
  try {
    const count = await processService.bulkRestore(ids, organizationId);
    await auditService.log({
      action: "BULK_RESTORE",
      entity: "Process",
      entityId: ids.join(","),
      newData: { count },
    });
    updateTag("processes");
    return { success: true, count };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}
