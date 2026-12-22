"use server"

import { listScopedClients } from "@/queries/registries";
import { updateTag } from "@/lib/cache-invalidate";
import { clientService } from "@/services/client.service";
import { auditService } from "@/services/audit.service";
import { createClientSchema, updateClientSchema } from "@/schemas/client.schema";
import { requirePermission } from "@/lib/rbac";
import { getRequestContext } from "@/lib/tenant";
import { saveImageUpload } from "@/lib/upload";
import { formatBlockingReferences } from "@/lib/entity-relations";
async function parseImageField(formData: FormData, field: string, kind: Parameters<typeof saveImageUpload>[1]) {
  const value = formData.get(field);
  return value instanceof File && value.size > 0 ? await saveImageUpload(value, kind) : (value as string) || undefined;
}

async function parseClientForm(formData: FormData) {
  const [image, favicon, background] = await Promise.all([
    parseImageField(formData, "image", "logo"),
    parseImageField(formData, "favicon", "favicon"),
    parseImageField(formData, "background", "background"),
  ]);

  return {
    image,
    favicon,
    background,
    name: formData.get("name") as string,
    legalName: (formData.get("legalName") as string) || undefined,
    document: (formData.get("document") as string) || "",
    linkCrm: (formData.get("linkCrm") as string) || undefined,
    site: (formData.get("site") as string) || undefined,
    email: (formData.get("email") as string) || "",
    phone: (formData.get("phone") as string) || "",
    responsible: (formData.get("responsible") as string) || undefined,
    color: (formData.get("color") as string) || "#22c55e",
    notes: (formData.get("notes") as string) || undefined,
    favorite: formData.get("favorite") === "true",
    status: formData.get("status") === "true",
  };
}

/** `fresh` reads the database instead of the shared cache — for forms that must show a registry created seconds ago. */
export async function listAllClients(opts?: { fresh?: boolean }) {
  const { organizationId, allowedClientIds } = await getRequestContext();
  return listScopedClients(organizationId, allowedClientIds, opts?.fresh === true);
}

/** For the "assign clients to a user" picker only — see clientService.listAllUnrestricted. */
export async function listAllClientsForAssignment() {
  const { organizationId, role, allowedClientIds } = await requirePermission("users", "update");
  // Only an admin releases any client; everyone else, only the ones they have.
  return role === "ADMIN"
    ? clientService.listAllUnrestricted(organizationId)
    : listScopedClients(organizationId, allowedClientIds, true);
}

export async function listActiveClientsWithTbc() {
  const { organizationId, allowedClientIds } = await getRequestContext();
  return clientService.listActiveWithTbc(organizationId, allowedClientIds);
}

export async function createClient(formData: FormData) {
  const { organizationId, userId } = await requirePermission("clients", "create");
  const parsed = createClientSchema.safeParse(await parseClientForm(formData));
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos", errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const entity = await clientService.create(parsed.data, organizationId, userId);
    await auditService.log({
      action: "CREATE",
      entity: "Client",
      entityId: entity.id,
      newData: { name: entity.name, linkCrm: entity.linkCrm },
    });
    updateTag("clients");
    return { success: true, data: entity };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function updateClient(id: string, formData: FormData) {
  const { organizationId, allowedClientIds } = await requirePermission("clients", "update");
  const parsed = updateClientSchema.safeParse(await parseClientForm(formData));
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos", errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const old = await clientService.getById(id, organizationId, allowedClientIds);
    const entity = await clientService.update(id, parsed.data, organizationId, allowedClientIds);
    await auditService.log({
      action: "UPDATE",
      entity: "Client",
      entityId: id,
      oldData: old ? { name: old.name, linkCrm: old.linkCrm } : undefined,
      newData: { name: entity.name, linkCrm: entity.linkCrm },
    });
    updateTag("clients");
    updateTag(`client-${id}`);
    return { success: true, data: entity };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function deleteClient(id: string) {
  const { organizationId, allowedClientIds } = await requirePermission("clients", "delete");
  try {
    const old = await clientService.getById(id, organizationId, allowedClientIds);
    await clientService.softDelete(id, organizationId, allowedClientIds);
    await auditService.log({
      action: "DELETE",
      entity: "Client",
      entityId: id,
      oldData: old ? { name: old.name, linkCrm: old.linkCrm } : undefined,
    });
    updateTag("clients");
    updateTag(`client-${id}`);
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function restoreClient(id: string) {
  const { organizationId, allowedClientIds } = await requirePermission("clients", "update");
  try {
    await clientService.restore(id, organizationId, allowedClientIds);
    await auditService.log({ action: "RESTORE", entity: "Client", entityId: id });
    updateTag("clients");
    updateTag(`client-${id}`);
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function setClientStatus(id: string, status: boolean) {
  const { organizationId, allowedClientIds } = await requirePermission("clients", "update");
  try {
    await clientService.setStatus(id, status, organizationId, allowedClientIds);
    await auditService.log({ action: status ? "ACTIVATE" : "DEACTIVATE", entity: "Client", entityId: id });
    updateTag("clients");
    updateTag(`client-${id}`);
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function bulkDeleteClients(ids: string[]) {
  const { organizationId, userId, allowedClientIds } = await requirePermission("clients", "delete");
  try {
    const result = await clientService.bulkSoftDelete(ids, organizationId, allowedClientIds);
    if (result.deletedIds.length) {
      await auditService.log({
        action: "BULK_DELETE",
        entity: "Client",
        entityId: result.deletedIds.join(","),
        organizationId,
        userId,
        newData: { count: result.deletedCount },
      });
    }
    if (result.blocked.length) {
      await auditService.logBulkDeleteBlocked("Client", result.blocked, organizationId, userId);
    }
    updateTag("clients");
    for (const clientId of result.deletedIds) updateTag(`client-${clientId}`);
    return {
      success: true,
      deletedCount: result.deletedCount,
      blocked: result.blocked.map((b) => ({ id: b.id, reasons: formatBlockingReferences(b.reasons) })),
    };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function bulkRestoreClients(ids: string[]) {
  const { organizationId, allowedClientIds } = await requirePermission("clients", "update");
  try {
    const count = await clientService.bulkRestore(ids, organizationId, allowedClientIds);
    await auditService.log({
      action: "BULK_RESTORE",
      entity: "Client",
      entityId: ids.join(","),
      newData: { count },
    });
    updateTag("clients");
    for (const clientId of ids) updateTag(`client-${clientId}`);
    return { success: true, count };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}
