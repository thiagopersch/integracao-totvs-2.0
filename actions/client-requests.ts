"use server"

import { prisma } from "@/lib/prisma"
import { requirePermission } from "@/lib/rbac"
import { auditService } from "@/services/audit.service"
import { requestStatusSchema, teamMessageSchema } from "@/schemas/client-request.schema"

/** Only requests of clients released to the user exist for them. */
async function ownRequest(id: string) {
  const ctx = await requirePermission("client_requests", "update")
  const request = await prisma.clientRequest.findFirst({
    where: { id, organizationId: ctx.organizationId, clientId: { in: ctx.allowedClientIds } },
    select: { id: true, status: true },
  })
  return { ctx, request }
}

export async function replyClientRequest(input: unknown) {
  const parsed = teamMessageSchema.safeParse(input)
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0]!.message }
  const { ctx, request } = await ownRequest(parsed.data.requestId)
  if (!request) return { success: false as const, error: "Solicitação não encontrada" }
  const user = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { name: true } })
  await prisma.clientRequestMessage.create({
    data: { requestId: request.id, userId: ctx.userId, authorName: user?.name ?? "Equipe", body: parsed.data.body },
  })
  // First answer takes it out of "Aberta".
  if (request.status === "OPEN") await prisma.clientRequest.update({ where: { id: request.id }, data: { status: "IN_PROGRESS" } })
  return { success: true as const }
}

export async function setClientRequestStatus(id: string, status: string) {
  const parsed = requestStatusSchema.safeParse(status)
  if (!parsed.success) return { success: false as const, error: "Situação inválida" }
  const { request } = await ownRequest(id)
  if (!request) return { success: false as const, error: "Solicitação não encontrada" }
  await prisma.clientRequest.update({ where: { id: request.id }, data: { status: parsed.data } })
  await auditService.log({ action: "UPDATE", entity: "ClientRequest", entityId: id, newData: { status: parsed.data } })
  return { success: true as const }
}
