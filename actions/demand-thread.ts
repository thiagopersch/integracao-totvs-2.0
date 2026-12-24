"use server"

import { z } from "zod"
import { attachmentError } from "@/lib/demand-attachments"
import { logger } from "@/lib/logger"
import { prisma } from "@/lib/prisma"
import { storePrivateFile } from "@/lib/private-file"
import { requirePermission } from "@/lib/rbac"
import { auditService } from "@/services/audit.service"
import { assertDemandVisible } from "@/services/demand-access.service"

/** Comments and attachments of a demand. Reading needs `demands:read`; writing, `demands:update`. */
export async function getDemandThread(demandId: string) {
  const ctx = await requirePermission("demands", "read")
  await assertDemandVisible(demandId, ctx)
  const [comments, attachments] = await Promise.all([
    prisma.comment.findMany({
      where: { demandId, deletedAt: null },
      orderBy: { createdAt: "asc" },
      select: { id: true, content: true, createdAt: true, userId: true, user: { select: { name: true } } },
    }),
    prisma.attachment.findMany({
      where: { demandId, deletedAt: null },
      orderBy: { createdAt: "asc" },
      // `url` stays on the server: downloads go through /api/demands/attachments/[id].
      select: { id: true, originalName: true, size: true, createdAt: true, uploadedById: true, uploadedBy: { select: { name: true } } },
    }),
  ])
  return { comments, attachments, userId: ctx.userId }
}

const commentSchema = z.string().trim().min(1, "Escreva o comentário").max(5000, "Comentário muito longo")

export async function addDemandComment(demandId: string, content: string) {
  const ctx = await requirePermission("demands", "update")
  const parsed = commentSchema.safeParse(content)
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0].message }
  try {
    await assertDemandVisible(demandId, ctx)
    const comment = await prisma.comment.create({ data: { demandId, userId: ctx.userId, content: parsed.data } })
    await auditService.log({ action: "CREATE", entity: "Comment", entityId: comment.id, newData: { demandId } })
    return { success: true as const }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}

/** Only the author removes their own comment. */
export async function deleteDemandComment(demandId: string, id: string) {
  const ctx = await requirePermission("demands", "update")
  try {
    await assertDemandVisible(demandId, ctx)
    const { count } = await prisma.comment.updateMany({ where: { id, demandId, userId: ctx.userId, deletedAt: null }, data: { deletedAt: new Date() } })
    if (!count) return { success: false as const, error: "Só quem escreveu pode excluir o comentário" }
    await auditService.log({ action: "DELETE", entity: "Comment", entityId: id, newData: { demandId } })
    return { success: true as const }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}

export async function addDemandAttachment(demandId: string, formData: FormData) {
  const ctx = await requirePermission("demands", "update")
  const file = formData.get("file")
  if (!(file instanceof File)) return { success: false as const, error: "Escolha um arquivo" }
  const invalid = attachmentError(file)
  if (invalid) return { success: false as const, error: invalid }
  try {
    await assertDemandVisible(demandId, ctx)
    const url = await storePrivateFile(file, `demands/${demandId}`)
    const originalName = file.name.slice(-200)
    const attachment = await prisma.attachment.create({
      data: { demandId, filename: originalName, originalName, mimeType: file.type || "application/octet-stream", size: file.size, url, uploadedById: ctx.userId },
    })
    await auditService.log({ action: "CREATE", entity: "Attachment", entityId: attachment.id, newData: { demandId, originalName } })
    return { success: true as const }
  } catch (error) {
    logger.error("Falha ao anexar arquivo na demanda", { demandId, error: (error as Error).message })
    return { success: false as const, error: "Não foi possível anexar o arquivo" }
  }
}

export async function deleteDemandAttachment(demandId: string, id: string) {
  const ctx = await requirePermission("demands", "update")
  try {
    await assertDemandVisible(demandId, ctx)
    const { count } = await prisma.attachment.updateMany({ where: { id, demandId, deletedAt: null }, data: { deletedAt: new Date() } })
    if (!count) return { success: false as const, error: "Anexo não encontrado" }
    await auditService.log({ action: "DELETE", entity: "Attachment", entityId: id, newData: { demandId } })
    return { success: true as const }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}
