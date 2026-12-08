"use server"

// Timeline of the client dashboard and the notes written on it.

import { z } from "zod"
import { requireClientDashboard } from "@/lib/client-dashboard-guard"
import { getDemandAnalystScope } from "@/lib/demand-scope"
import { hasPermission } from "@/lib/permissions"
import { prisma } from "@/lib/prisma"
import { auditService } from "@/services/audit.service"
import { clientTimelineService, TIMELINE_TYPES, type TimelineType } from "@/services/client-timeline.service"

const querySchema = z.object({
  type: z.enum(TIMELINE_TYPES).nullable(),
  cursor: z.object({ at: z.string().datetime(), ids: z.array(z.string().max(80)).max(1000) }).nullable(),
})

const noteSchema = z.object({
  body: z.string().trim().min(1, "Escreva a anotação").max(4000, "Máximo de 4000 caracteres"),
  /** When it happened (yyyy-MM-dd); empty = now. */
  occurredOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
})

/** The grant that owns each source; notes come with the dashboard itself. */
const GRANTS: Record<TimelineType, [resource: string, action: string] | null> = {
  note: null,
  demand: ["demands", "read"],
  error: ["ps_log_analysis", "execute"],
  triage: ["ps_log_analysis", "execute"],
  spike: ["ps_log_analysis", "execute"],
  backup: ["backups", "read"],
  audit: ["activity_logs", "read"],
  meeting: ["agenda", "read"],
}

/** Which sources this person may see, and whose demands. */
async function accessFor(ctx: Awaited<ReturnType<typeof requireClientDashboard>>) {
  const types = new Set(TIMELINE_TYPES.filter((t) => !GRANTS[t] || hasPermission(ctx.permissions, ...GRANTS[t]!)))
  const analystScope = types.has("demand") ? ((await getDemandAnalystScope(ctx)) ?? null) : null
  return { types, analystScope }
}

export async function getClientTimeline(clientId: string, input: unknown) {
  const ctx = await requireClientDashboard(clientId)
  const { type, cursor } = querySchema.parse(input)
  const access = await accessFor(ctx)
  const page = await clientTimelineService.list(ctx.organizationId, clientId, access, type, cursor)
  return { ...page, types: [...access.types], canWrite: hasPermission(ctx.permissions, "clients", "update") }
}

export type ClientTimeline = Awaited<ReturnType<typeof getClientTimeline>>

export async function getClientTimelineChart(clientId: string, input: unknown) {
  const ctx = await requireClientDashboard(clientId)
  const { type } = querySchema.pick({ type: true }).parse(input)
  return clientTimelineService.monthly(ctx.organizationId, clientId, await accessFor(ctx), type)
}

export type ClientTimelineChart = Awaited<ReturnType<typeof getClientTimelineChart>>

export async function addClientNote(clientId: string, input: unknown) {
  const ctx = await requireClientDashboard(clientId, ["clients", "update"])
  const parsed = noteSchema.safeParse(input)
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0]?.message ?? "Dados inválidos" }
  const user = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { name: true } })
  const note = await prisma.clientNote.create({
    data: {
      organizationId: ctx.organizationId,
      clientId,
      userId: ctx.userId,
      userName: user?.name ?? ctx.email,
      body: parsed.data.body,
      // Noon UTC keeps the chosen calendar day in the app's time zone.
      occurredAt: parsed.data.occurredOn ? new Date(`${parsed.data.occurredOn}T12:00:00.000Z`) : new Date(),
    },
  })
  await auditService.log({
    action: "CREATE",
    entity: "ClientNote",
    entityId: note.id,
    newData: { clientId },
    notify: false,
  })
  return { success: true as const }
}

export async function deleteClientNote(clientId: string, noteId: string) {
  const ctx = await requireClientDashboard(clientId, ["clients", "update"])
  const id = z.string().uuid().parse(noteId)
  const removed = await prisma.clientNote.updateMany({
    where: { id, clientId, organizationId: ctx.organizationId, deletedAt: null },
    data: { deletedAt: new Date() },
  })
  if (!removed.count) return { success: false as const, error: "Anotação não encontrada" }
  await auditService.log({ action: "DELETE", entity: "ClientNote", entityId: id, newData: { clientId }, notify: false })
  return { success: true as const }
}
