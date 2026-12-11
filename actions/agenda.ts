"use server";

import type { z } from "zod";
import { denyUnlessPermitted } from "@/lib/rbac";
import { getRequestContext, type RequestContext } from "@/lib/tenant";
import { describeAgendaError, inRequestTimeZone } from "@/lib/agenda/server";
import {
  createEventSchema,
  deleteEventSchema,
  linkClientSchema,
  respondSchema,
  updateEventSchema,
} from "@/schemas/agenda.schema";
import { agendaService } from "@/services/agenda.service";
import { auditService } from "@/services/audit.service";
import { googleCalendarService, type CalendarSession } from "@/services/google-calendar.service";

type Result<T> = { success: true; data: T } | { success: false; error: string; code?: string };

/** Guard, validation, the user's own calendar and an audit row with ids only (no titles or guests). */
async function run<S extends z.ZodType, T>(
  action: string,
  audit: { action: string; entity: string },
  schema: S,
  input: unknown,
  execute: (data: z.infer<S>, ctx: RequestContext, session: CalendarSession) => Promise<T>
): Promise<Result<T>> {
  const denied = await denyUnlessPermitted("agenda", action);
  if (denied) return { success: false, error: denied.error };
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  try {
    const ctx = await getRequestContext();
    const session = await googleCalendarService.open(ctx.userId, ctx.organizationId);
    const data = await inRequestTimeZone(() => execute(parsed.data, ctx, session));
    const { eventId, scope } = parsed.data as { eventId?: string; scope?: string };
    await auditService.log({
      ...audit,
      entityId: eventId ?? (data as { eventId?: string } | undefined)?.eventId ?? ctx.userId,
      organizationId: ctx.organizationId,
      userId: ctx.userId,
      newData: scope ? { scope } : undefined,
      notify: false,
    });
    return { success: true, data };
  } catch (error) {
    const { message, code } = describeAgendaError(error);
    return { success: false, error: message, code };
  }
}

export async function createAgendaEvent(input: unknown) {
  return run("create", { action: "CREATE", entity: "CalendarEvent" }, createEventSchema, input, (data, ctx, session) =>
    agendaService.create(ctx, session, data)
  );
}

export async function updateAgendaEvent(input: unknown) {
  return run("update", { action: "UPDATE", entity: "CalendarEvent" }, updateEventSchema, input, (data, ctx, session) =>
    agendaService.update(ctx, session, data)
  );
}

export async function deleteAgendaEvent(input: unknown) {
  return run("delete", { action: "DELETE", entity: "CalendarEvent" }, deleteEventSchema, input, async (data, ctx, session) => {
    await agendaService.remove(ctx, session, data);
  });
}

export async function respondAgendaEvent(input: unknown) {
  return run("update", { action: "RESPOND", entity: "CalendarEvent" }, respondSchema, input, (data, _ctx, session) =>
    agendaService.respond(session, data)
  );
}

export async function setAgendaEventClient(input: unknown) {
  return run("update", { action: "LINK", entity: "CalendarEventLink" }, linkClientSchema, input, (data, ctx, session) =>
    agendaService.setClient(ctx, session, data)
  );
}

export async function disconnectGoogleCalendar(): Promise<Result<null>> {
  const { userId, organizationId } = await getRequestContext();
  try {
    await googleCalendarService.disconnect(userId);
    await auditService.log({
      action: "DISCONNECT",
      entity: "GoogleCalendarConnection",
      entityId: userId,
      organizationId,
      userId,
      notify: false,
    });
    return { success: true, data: null };
  } catch (error) {
    return { success: false, error: describeAgendaError(error).message };
  }
}
