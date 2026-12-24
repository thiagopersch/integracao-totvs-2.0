"use server"

// "Contatos" and "Documentos" tabs of the client dashboard: reading needs the dashboard grant,
// writing also needs clients:update.

import { z } from "zod"
import { requireClientDashboard } from "@/lib/client-dashboard-guard"
import { contactSchema } from "@/lib/client-contacts"
import { attachmentError } from "@/lib/demand-attachments"
import { logger } from "@/lib/logger"
import { hasPermission } from "@/lib/permissions"
import { prisma } from "@/lib/prisma"
import { storePrivateFile } from "@/lib/private-file"
import { auditService } from "@/services/audit.service"

const WRITE: [string, string] = ["clients", "update"]
const idSchema = z.string().uuid()

export async function listClientContacts(clientId: string) {
  const ctx = await requireClientDashboard(clientId)
  const contacts = await prisma.clientContact.findMany({
    where: { clientId, deletedAt: null },
    orderBy: { name: "asc" },
    select: { id: true, name: true, role: true, email: true, phone: true, notes: true },
  })
  return { contacts, canWrite: hasPermission(ctx.permissions, ...WRITE) }
}

export async function saveClientContact(clientId: string, input: unknown, id?: string) {
  await requireClientDashboard(clientId, WRITE)
  const parsed = contactSchema.safeParse(input)
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0].message }
  if (id) {
    const { count } = await prisma.clientContact.updateMany({ where: { id: idSchema.parse(id), clientId, deletedAt: null }, data: parsed.data })
    if (!count) return { success: false as const, error: "Contato não encontrado" }
  } else {
    id = (await prisma.clientContact.create({ data: { ...parsed.data, clientId } })).id
  }
  // Names, e-mails and phones stay out of the audit trail.
  await auditService.log({ action: "UPDATE", entity: "ClientContact", entityId: id, newData: { clientId } })
  return { success: true as const }
}

export async function deleteClientContact(clientId: string, id: string) {
  await requireClientDashboard(clientId, WRITE)
  const { count } = await prisma.clientContact.updateMany({ where: { id: idSchema.parse(id), clientId, deletedAt: null }, data: { deletedAt: new Date() } })
  if (!count) return { success: false as const, error: "Contato não encontrado" }
  await auditService.log({ action: "DELETE", entity: "ClientContact", entityId: id, newData: { clientId } })
  return { success: true as const }
}

export async function listClientDocuments(clientId: string) {
  const ctx = await requireClientDashboard(clientId)
  // `url` stays on the server: downloads go through /api/clients/documents/[id].
  const documents = await prisma.clientDocument.findMany({
    where: { clientId, deletedAt: null },
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, description: true, size: true, uploadedByName: true, createdAt: true },
  })
  return { documents: documents.map((d) => ({ ...d, createdAt: d.createdAt.toISOString() })), canWrite: hasPermission(ctx.permissions, ...WRITE) }
}

export async function addClientDocument(clientId: string, formData: FormData) {
  const ctx = await requireClientDashboard(clientId, WRITE)
  const file = formData.get("file")
  if (!(file instanceof File)) return { success: false as const, error: "Escolha um arquivo" }
  const invalid = attachmentError(file)
  if (invalid) return { success: false as const, error: invalid }
  const description = String(formData.get("description") ?? "").trim().slice(0, 500) || null
  try {
    const url = await storePrivateFile(file, `clients/${clientId}`)
    const user = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { name: true } })
    const name = file.name.slice(-200)
    const document = await prisma.clientDocument.create({
      data: { clientId, name, description, size: file.size, url, uploadedByName: user?.name ?? ctx.email },
    })
    await auditService.log({ action: "CREATE", entity: "ClientDocument", entityId: document.id, newData: { clientId, name } })
    return { success: true as const }
  } catch (error) {
    logger.error("Falha ao guardar documento do cliente", { clientId, error: (error as Error).message })
    return { success: false as const, error: "Não foi possível guardar o arquivo" }
  }
}

export async function deleteClientDocument(clientId: string, id: string) {
  await requireClientDashboard(clientId, WRITE)
  const { count } = await prisma.clientDocument.updateMany({ where: { id: idSchema.parse(id), clientId, deletedAt: null }, data: { deletedAt: new Date() } })
  if (!count) return { success: false as const, error: "Documento não encontrado" }
  await auditService.log({ action: "DELETE", entity: "ClientDocument", entityId: id, newData: { clientId } })
  return { success: true as const }
}
