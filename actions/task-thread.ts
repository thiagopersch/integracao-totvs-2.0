"use server"

import { attachmentError } from "@/lib/demand-attachments"
import { logger } from "@/lib/logger"
import { prisma } from "@/lib/prisma"
import { storePrivateFile } from "@/lib/private-file"
import { requirePermission } from "@/lib/rbac"
import { auditService } from "@/services/audit.service"
import { projectTaskService } from "@/services/project-task.service"

/** Attachments of a project task. Reading needs `project_tasks:read`; writing, `project_tasks:update`. */
export async function getTaskAttachments(projectId: string, taskId: string) {
  const ctx = await requirePermission("project_tasks", "read")
  await projectTaskService.assertTask(taskId, projectId, ctx)
  // `url` stays on the server: downloads go through /api/projects/attachments/[id].
  return prisma.projectTaskAttachment.findMany({
    where: { taskId, deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, size: true },
  })
}

export async function addTaskAttachment(projectId: string, taskId: string, formData: FormData) {
  const ctx = await requirePermission("project_tasks", "update")
  const file = formData.get("file")
  if (!(file instanceof File)) return { success: false as const, error: "Escolha um arquivo" }
  const invalid = attachmentError(file)
  if (invalid) return { success: false as const, error: invalid }
  try {
    await projectTaskService.assertTask(taskId, projectId, ctx)
    const url = await storePrivateFile(file, `tasks/${taskId}`)
    const attachment = await prisma.projectTaskAttachment.create({
      data: { taskId, name: file.name.slice(-200), size: file.size, url, uploadedById: ctx.userId },
    })
    await auditService.log({ action: "CREATE", entity: "ProjectTaskAttachment", entityId: attachment.id, newData: { taskId }, notify: false })
    return { success: true as const }
  } catch (error) {
    logger.error("Falha ao anexar arquivo na tarefa", { taskId, error: (error as Error).message })
    return { success: false as const, error: "Não foi possível anexar o arquivo" }
  }
}

export async function deleteTaskAttachment(projectId: string, taskId: string, id: string) {
  const ctx = await requirePermission("project_tasks", "update")
  try {
    await projectTaskService.assertTask(taskId, projectId, ctx)
    const { count } = await prisma.projectTaskAttachment.updateMany({ where: { id, taskId, deletedAt: null }, data: { deletedAt: new Date() } })
    if (!count) return { success: false as const, error: "Anexo não encontrado" }
    await auditService.log({ action: "DELETE", entity: "ProjectTaskAttachment", entityId: id, newData: { taskId }, notify: false })
    return { success: true as const }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}
