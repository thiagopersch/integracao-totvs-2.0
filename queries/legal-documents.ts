// Cached reads. Not a "use server" module: listLegalDocuments takes organizationId as a trusted argument.
import { cacheTag } from "next/cache"
import { legalDocumentService } from "@/services/legal-document.service"
import { isMissingTableError, logMigrationPending } from "@/lib/prisma-errors"
import type { LegalText } from "@/lib/legal"
import type { ListParams } from "@/types/common"

export async function listLegalDocuments(params: ListParams, organizationId: string) {
  "use cache"
  cacheTag("legalDocuments")
  return legalDocumentService.list(params, organizationId)
}

export async function listPublicLegalTexts(): Promise<LegalText[]> {
  "use cache"
  cacheTag("legalDocuments")
  try {
    return await legalDocumentService.listPublic()
  } catch (error) {
    if (!isMissingTableError(error)) throw error
    logMigrationPending("Textos legais", error)
    return []
  }
}
