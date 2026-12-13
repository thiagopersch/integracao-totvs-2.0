import {
  createAgendaEvent,
  deleteAgendaEvent,
  respondAgendaEvent,
  setAgendaEventClient,
  updateAgendaEvent,
} from "@/actions/agenda"
import { listAllClients } from "@/actions/admin/clients"
import { whenLabel, timeRange } from "@/components/agenda/event-labels"
import { addDays, DEFAULT_TIME_ZONE, formatDay, isTimeZone, toDay, toTime } from "@/lib/agenda/dates"
import { eventDay, type AgendaEvent } from "@/lib/agenda/events"
import { findFreeSlots, unknownCalendars } from "@/lib/agenda/free-slots"
import { eventDays } from "@/lib/agenda/layout"
import { describeRecurrence } from "@/lib/agenda/recurrence"
import { describeAgendaError } from "@/lib/agenda/server"
import { runInTimeZone } from "@/lib/agenda/zone-context"
import { MobileApiError } from "@/lib/mobile-api"
import { hasPermission } from "@/lib/permissions"
import type { RequestContext } from "@/lib/tenant"
import { eventQuerySchema, eventsQuerySchema, freeBusyQuerySchema, peopleQuerySchema } from "@/schemas/agenda.schema"
import { agendaService, type ClientMeeting } from "@/services/agenda.service"
import { googleCalendarService, type CalendarSession } from "@/services/google-calendar.service"
import { rpc, str, type RpcModule } from "../define"

/**
 * Agenda (Google Calendar) — what the web reads through app/api/agenda/* (cookie routes the app
 * can't reach) and the actions of actions/agenda.ts. Every call runs in the zone the app sends
 * (the web keeps it in a cookie), and events come with their labels already in that zone.
 */

const zoneOf = (value: unknown) => (typeof value === "string" && isTimeZone(value) ? value : DEFAULT_TIME_ZONE)

/** The web route's error mapping (NOT_CONNECTED, REAUTH… keep their code for the app). */
function fail(error: unknown): never {
  if (error instanceof MobileApiError) throw error
  const { message, code, status } = describeAgendaError(error)
  throw new MobileApiError(status, code, message)
}

/** A read on the user's own calendar (agendaRead of lib/agenda/server.ts). */
async function read<T>(ctx: RequestContext, zone: unknown, work: (session: CalendarSession) => Promise<T>) {
  try {
    const session = await googleCalendarService.open(ctx.userId, ctx.organizationId)
    return await runInTimeZone(zoneOf(zone), () => work(session))
  } catch (error) {
    fail(error)
  }
}

/** Body checked like the web's agendaQuery (e-mails and terms stay out of URLs there too). */
function parse<T>(
  schema: {
    safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: { message: string }[] } }
  },
  value: unknown
): T {
  const parsed = schema.safeParse(value)
  if (!parsed.success) throw new MobileApiError(400, "VALIDATION", parsed.error.issues[0]?.message ?? "Dados inválidos")
  return parsed.data
}

/** An action of actions/agenda.ts in the app's zone; `{ success:false, code }` keeps its code. */
async function act<T>(
  zone: unknown,
  work: () => Promise<{ success: true; data: T } | { success: false; error: string; code?: string }>
) {
  const result = await runInTimeZone(zoneOf(zone), work)
  if (!result.success)
    throw new MobileApiError(result.code === "CONFLICT" ? 409 : 422, result.code ?? "VALIDATION", result.error)
  return { success: true as const, data: result.data }
}

/** The labels the web computes in the browser (eventDays, timeRange, whenLabel), in the call's zone. */
function withLabels(event: AgendaEvent) {
  const { first, last } = eventDays(event)
  const past = event.allDay ? last < toDay(new Date()) : Date.parse(event.end) < Date.now()
  return {
    ...event,
    past,
    labels: { day: eventDay(event), first, last, time: timeRange(event), when: whenLabel(event) },
  }
}

const meetingWhen = (meeting: ClientMeeting) => {
  if (!meeting.start) return "-"
  const day = formatDay(meeting.allDay ? meeting.start : toDay(meeting.start), {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  })
  return meeting.allDay ? day : `${day} ${toTime(meeting.start)}`
}

export const agenda: RpcModule = {
  /** The page's getStatus, plus what the app shows next to it. */
  "agenda.status": rpc(["agenda", "read"], async (ctx) => {
    const status = await googleCalendarService.getStatus(ctx.userId, ctx.organizationId)
    return {
      ...status,
      canConfigure: hasPermission(ctx.permissions, "google_agenda_settings", "manage"),
      can: {
        create: hasPermission(ctx.permissions, "agenda", "create"),
        update: hasPermission(ctx.permissions, "agenda", "update"),
        delete: hasPermission(ctx.permissions, "agenda", "delete"),
        clients: hasPermission(ctx.permissions, "clients", "read"),
      },
    }
  }),
  /** The web's time-zone combobox (Intl.supportedValuesOf is not available on every phone). */
  "agenda.zones": rpc(["agenda", "read"], () => Intl.supportedValuesOf("timeZone")),
  "agenda.calendars": rpc(["agenda", "read"], (ctx) =>
    read(ctx, undefined, (session) => agendaService.listCalendars(session))
  ),
  "agenda.events": rpc(["agenda", "read"], (ctx, query: unknown, zone: unknown) => {
    const { calendarIds, from, to } = parse(eventsQuerySchema, query)
    return read(ctx, zone, async (session) => {
      const result = await agendaService.listEvents(session, calendarIds, from, to)
      // "Today" in the chosen zone: the app formats dates without Intl.
      return { ...result, events: result.events.map(withLabels), today: toDay(new Date()) }
    })
  }),
  "agenda.event": rpc(["agenda", "read"], (ctx, ref: unknown, zone: unknown) => {
    const { calendarId, eventId } = parse(eventQuerySchema, ref)
    return read(ctx, zone, async (session) => {
      const detail = await agendaService.getDetail(ctx, session, calendarId, eventId)
      return {
        ...detail,
        event: withLabels(detail.event),
        recurrenceLabel: detail.recurring ? describeRecurrence(detail.form.recurrence) : null,
      }
    })
  }),
  "agenda.people": rpc(["agenda", "read"], (ctx, query: unknown) => {
    const { q } = parse(peopleQuerySchema, query)
    return read(ctx, undefined, (session) => agendaService.searchPeople(ctx, session, q))
  }),
  /** "Encontrar horário livre": freeBusy + findFreeSlots, as the web sheet does in the browser. */
  "agenda.freeSlots": rpc(["agenda", "read"], (ctx, query: unknown, search: unknown, zone: unknown) => {
    const { emails, from, to } = parse(freeBusyQuerySchema, query)
    const s = (search && typeof search === "object" ? search : {}) as {
      durationMinutes?: unknown
      workStart?: unknown
      workEnd?: unknown
    }
    const duration = Number(s.durationMinutes)
    const workStart = typeof s.workStart === "string" && /^\d{2}:\d{2}$/.test(s.workStart) ? s.workStart : "09:00"
    const workEnd = typeof s.workEnd === "string" && /^\d{2}:\d{2}$/.test(s.workEnd) ? s.workEnd : "18:00"
    if (!Number.isInteger(duration) || duration < 15 || duration > 480 || workEnd <= workStart) {
      throw new MobileApiError(422, "VALIDATION", "Informe o período e o expediente")
    }
    return read(ctx, zone, async (session) => {
      const { dayStart } = await import("@/lib/agenda/dates")
      const calendars = await session.gateway.freeBusy(
        emails,
        dayStart(from).toISOString(),
        dayStart(addDays(to, 1)).toISOString()
      )
      const missing = emails.filter((email) => !calendars[email])
      const slots = findFreeSlots(calendars, {
        from,
        to,
        durationMinutes: duration,
        workStart,
        workEnd,
        now: new Date(),
      })
      return {
        unknown: [...unknownCalendars(calendars), ...missing],
        slots: slots.map((slot) => ({
          ...slot,
          day: toDay(slot.start),
          dayLabel: formatDay(toDay(slot.start), { weekday: "long", day: "2-digit", month: "2-digit" }),
          time: `${toTime(slot.start)} – ${toTime(slot.end)}`,
          startWall: `${toDay(slot.start)}T${toTime(slot.start)}`,
          endWall: `${toDay(slot.end)}T${toTime(slot.end)}`,
        })),
      }
    })
  }),
  /** Reuniões of a client (the client's "Reuniões" page). */
  "agenda.clientMeetings": rpc(["agenda", "read"], (ctx, clientId: unknown, cursor: unknown, zone: unknown) =>
    read(ctx, zone, async (session) => {
      const page = await agendaService.clientMeetings(ctx, session, str(clientId), str(cursor) || undefined)
      return { ...page, items: page.items.map((m) => ({ ...m, when: meetingWhen(m) })) }
    })
  ),
  /** Clients the event can be linked to (the web's AsyncAutocomplete of clients). */
  "agenda.clientOptions": rpc(["clients", "read"], async () =>
    (await listAllClients()).map((c) => ({ id: c.id, name: c.name, color: c.color, active: c.status !== false }))
  ),

  "agenda.create": rpc(["agenda", "create"], (_ctx, input: unknown, zone: unknown) =>
    act(zone, () => createAgendaEvent(input))
  ),
  "agenda.update": rpc(["agenda", "update"], (_ctx, input: unknown, zone: unknown) =>
    act(zone, () => updateAgendaEvent(input))
  ),
  "agenda.delete": rpc(["agenda", "delete"], (_ctx, input: unknown, zone: unknown) =>
    act(zone, () => deleteAgendaEvent(input))
  ),
  "agenda.respond": rpc(["agenda", "update"], (_ctx, input: unknown, zone: unknown) =>
    act(zone, () => respondAgendaEvent(input))
  ),
  "agenda.setClient": rpc(["agenda", "update"], (_ctx, input: unknown) =>
    act(undefined, () => setAgendaEventClient(input))
  ),
}
