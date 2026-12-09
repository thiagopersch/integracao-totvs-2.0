import { prisma } from "@/lib/prisma"
import { BaseRepository, type BulkDeleteResult } from "@/repositories/base.repository"
import { isPinnedSlug, LEGAL_DEFAULTS, PINNED_SLUGS } from "@/lib/legal"
import type { LegalDocumentInput } from "@/schemas/legal-document.schema"
import type { LegalDocument } from "@/generated/prisma/client"
import type { ListParams } from "@/types/common"

class LegalDocumentRepository extends BaseRepository<LegalDocument> {
  constructor() {
    super(prisma.legalDocument, ["title", "slug"], "legal_documents", "LegalDocument")
  }
}

const repository = new LegalDocumentRepository()

const PINNED_MESSAGE =
  "Política de Privacidade e Termos de Serviço não podem ser excluídos, desativados ou mudar de endereço."

async function mustFind(id: string, organizationId: string) {
  const document = await repository.findById(id, organizationId)
  if (!document) throw new Error("Texto não encontrado")
  return document
}

export const legalDocumentService = {
  list(params: ListParams, organizationId: string) {
    return repository.findAll(params, organizationId)
  },

  getById(id: string, organizationId: string) {
    return repository.findById(id, organizationId)
  },

  /** Creates the pinned texts that are missing, so they can be edited. Idempotent. */
  async ensurePinned(organizationId: string) {
    await prisma.legalDocument.createMany({
      data: PINNED_SLUGS.map((slug) => ({
        organizationId,
        slug,
        title: LEGAL_DEFAULTS[slug].title,
        content: LEGAL_DEFAULTS[slug].content,
      })),
      skipDuplicates: true,
    })
  },

  async create(input: LegalDocumentInput, organizationId: string) {
    const existing = await prisma.legalDocument.findFirst({ where: { slug: input.slug, organizationId } })
    if (existing && !existing.deletedAt) throw new Error("Endereço já cadastrado")
    // The address is unique even after a soft delete: reuse that row.
    if (existing) return repository.update(existing.id, { ...input, deletedAt: null }, organizationId)
    return repository.create({ ...input, organizationId })
  },

  async update(id: string, input: LegalDocumentInput, organizationId: string) {
    const current = await mustFind(id, organizationId)
    if (isPinnedSlug(current.slug) && (input.slug !== current.slug || !input.status)) throw new Error(PINNED_MESSAGE)
    const other = await prisma.legalDocument.findFirst({ where: { slug: input.slug, organizationId, id: { not: id } } })
    if (other) throw new Error("Endereço já cadastrado")
    return repository.update(id, input, organizationId)
  },

  async softDelete(id: string, organizationId: string) {
    if (isPinnedSlug((await mustFind(id, organizationId)).slug)) throw new Error(PINNED_MESSAGE)
    return repository.softDelete(id, organizationId)
  },

  async setStatus(id: string, status: boolean, organizationId: string) {
    if (!status && isPinnedSlug((await mustFind(id, organizationId)).slug)) throw new Error(PINNED_MESSAGE)
    return repository.setStatus(id, status, organizationId)
  },

  restore(id: string, organizationId: string) {
    return repository.restore(id, organizationId)
  },

  async bulkSoftDelete(ids: string[], organizationId: string): Promise<BulkDeleteResult & { pinnedIds: string[] }> {
    const pinned = await prisma.legalDocument.findMany({
      where: { id: { in: ids }, organizationId, slug: { in: [...PINNED_SLUGS] } },
      select: { id: true },
    })
    const pinnedIds = pinned.map((p) => p.id)
    const result = await repository.bulkSoftDelete(
      ids.filter((id) => !pinnedIds.includes(id)),
      organizationId
    )
    return { ...result, pinnedIds }
  },

  /** For the public pages (no session): the oldest organization's active texts. */
  async listPublic() {
    const organization = await prisma.organization.findFirst({
      where: { deletedAt: null },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    })
    if (!organization) return []
    return prisma.legalDocument.findMany({
      where: { organizationId: organization.id, deletedAt: null, status: true },
      orderBy: { title: "asc" },
      select: { slug: true, title: true, content: true, updatedAt: true },
    })
  },
}
