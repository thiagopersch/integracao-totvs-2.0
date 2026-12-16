"use server"

import { z } from "zod"
import { denyUnlessPermitted } from "@/lib/rbac"
import { getRequestContext } from "@/lib/tenant"
import { describeAgendaError } from "@/lib/agenda/server"
import { agendaService } from "@/services/agenda.service"
import { auditService } from "@/services/audit.service"
import { googleCalendarService } from "@/services/google-calendar.service"
import { userCalendarService } from "@/services/user-calendar.service"

const saveSchema = z.object({ calendarIds: z.array(z.string().min(1).max(300)).max(50) })

type Result<T> = { success: true; data: T } | { success: false; error: string }

/**
 * Registers which calendars of the user's own Google account are theirs. Every id is checked
 * against that account's calendar list (read with the user's own grant), never trusted from the
 * browser, and the name stored is the one Google reports.
 */
export async function saveMyCalendars(input: unknown): Promise<Result<{ count: number }>> {
  const denied = await denyUnlessPermitted("agenda", "read")
  if (denied) return { success: false, error: denied.error }
  const parsed = saveSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "Dados inválidos" }
  try {
    const ctx = await getRequestContext()
    const session = await googleCalendarService.open(ctx.userId, ctx.organizationId)
    const all = await agendaService.listAllCalendars(session)
    const wanted = new Set(parsed.data.calendarIds)
    const chosen = all.filter((c) => wanted.has(c.id))
    if (chosen.length !== wanted.size)
      return { success: false, error: "Há agendas que não pertencem à sua conta Google" }
    await userCalendarService.replace(
      ctx.userId,
      ctx.organizationId,
      chosen.map((c) => ({ calendarId: c.id, name: c.name }))
    )
    await auditService.log({
      action: "UPDATE",
      entity: "UserCalendar",
      entityId: ctx.userId,
      organizationId: ctx.organizationId,
      userId: ctx.userId,
      newData: { count: chosen.length },
      notify: false,
    })
    return { success: true, data: { count: chosen.length } }
  } catch (error) {
    return { success: false, error: describeAgendaError(error).message }
  }
}
