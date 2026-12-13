"use server"

import { updateTag } from "@/lib/cache-invalidate"
import { legalDocumentService } from "@/services/legal-document.service"
import { auditService } from "@/services/audit.service"
import { legalDocumentSchema } from "@/schemas/legal-document.schema"
import { requirePermission } from "@/lib/rbac"
import { formatBlockingReferences } from "@/lib/entity-relations"

const guard = () => requirePermission("settings", "manage")

/** Runs a mutation, refreshing the admin list and the public pages. */
async function run<T>(mutation: () => Promise<T>) {
  try {
    const data = await mutation()
    updateTag("legalDocuments")
    return { success: true as const, data }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}

export async function saveLegalDocument(input: unknown, id?: string) {
  const { organizationId } = await guard()
  const parsed = legalDocumentSchema.safeParse(input)
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0].message }

  return run(async () => {
    const old = id ? await legalDocumentService.getById(id, organizationId) : null
    const entity = id
      ? await legalDocumentService.update(id, parsed.data, organizationId)
      : await legalDocumentService.create(parsed.data, organizationId)
    await auditService.log({
      action: id ? "UPDATE" : "CREATE",
      entity: "LegalDocument",
      entityId: entity.id,
      oldData: old ? { slug: old.slug, title: old.title, content: old.content } : undefined,
      newData: { slug: entity.slug, title: entity.title, content: entity.content },
    })
  })
}

export async function deleteLegalDocument(id: string) {
  const { organizationId } = await guard()
  return run(async () => {
    const old = await legalDocumentService.softDelete(id, organizationId)
    await auditService.log({
      action: "DELETE",
      entity: "LegalDocument",
      entityId: id,
      oldData: { slug: old.slug, title: old.title },
    })
  })
}

export async function restoreLegalDocument(id: string) {
  const { organizationId } = await guard()
  return run(async () => {
    await legalDocumentService.restore(id, organizationId)
    await auditService.log({ action: "RESTORE", entity: "LegalDocument", entityId: id })
  })
}

export async function setLegalDocumentStatus(id: string, status: boolean) {
  const { organizationId } = await guard()
  return run(async () => {
    await legalDocumentService.setStatus(id, status, organizationId)
    await auditService.log({ action: status ? "ACTIVATE" : "DEACTIVATE", entity: "LegalDocument", entityId: id })
  })
}

export async function bulkDeleteLegalDocuments(ids: string[]) {
  const { organizationId, userId } = await guard()
  const result = await run(async () => {
    const outcome = await legalDocumentService.bulkSoftDelete(ids, organizationId)
    if (outcome.deletedIds.length) {
      await auditService.log({
        action: "BULK_DELETE",
        entity: "LegalDocument",
        entityId: outcome.deletedIds.join(","),
        organizationId,
        userId,
        newData: { count: outcome.deletedCount },
      })
    }
    return outcome
  })
  if (!result.success) return result
  const { deletedCount, blocked, pinnedIds } = result.data
  return {
    success: true as const,
    deletedCount,
    blocked: [
      ...blocked.map((b) => ({ id: b.id, reasons: formatBlockingReferences(b.reasons) })),
      ...pinnedIds.map((id) => ({ id, reasons: "texto fixo, usado nas páginas públicas" })),
    ],
  }
}
