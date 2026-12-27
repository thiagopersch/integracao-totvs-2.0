/**
 * Agenda operations on the signed-in user's own Google Calendar. Every read and write goes through
 * that user's grant, so Google decides what they may see or change. Nothing about events is stored:
 * only the event ⇄ client link.
 */
import { logger } from "@/lib/logger";
import { ownerWhere } from "@/lib/client-access"
import { requesterScopeWhere } from "@/lib/registry-scope"
import { randomUUID } from "node:crypto"
import { prisma } from "@/lib/prisma"
import { mapWithConcurrency } from "@/lib/concurrency"
import { assertClientAllowed } from "@/lib/client-access"
import { hasPermission } from "@/lib/permissions"
import type { RequestContext } from "@/lib/tenant"
import { addDays, dayStart, diffDays } from "@/lib/agenda/dates"
import { buildRecurrence, continuationRule, endBefore, shiftWeekdays } from "@/lib/agenda/recurrence"
import {
  contentPatch,
  meetLinkOf,
  moveSeriesTimes,
  recurrenceChanged,
  timesChanged,
  timesOf,
  toAgendaCalendar,
  toAgendaEvent,
  toForm,
  toInsertBody,
  type AgendaCalendar,
  type AgendaEvent,
  type AgendaEventForm,
} from "@/lib/agenda/events"
import {
  GoogleCalendarError,
  type GDateTime,
  type GEvent,
  type GEventWrite,
  type Person,
} from "@/lib/google-calendar/types"
import type { CalendarSession } from "@/services/google-calendar.service"
import type {
  CreateEventInput,
  DeleteEventInput,
  LinkClientInput,
  RespondInput,
  UpdateEventInput,
} from "@/schemas/agenda.schema"

const CONCURRENCY = 5
const MEETINGS_PAGE = 20

export type EventsResult = { events: AgendaEvent[]; errors: { calendarId: string; message: string }[] }

export type EventDetail = {
  event: AgendaEvent
  /** Values for the form; recurrence comes from the series. */
  form: AgendaEventForm
  recurring: boolean
  client: { id: string; name: string } | null
  /** Linked to a client outside this user's access: it can't be changed from here. */
  clientHidden: boolean
}

export type ClientMeeting = {
  linkId: string
  linkedAt: string
  /** false: this user has no access to the event in Google; no detail is returned. */
  accessible: boolean
  title: string
  start: string | null
  allDay: boolean
  recurring: boolean
  upcoming: boolean
  organizer: string
  meetLink?: string
  htmlLink?: string
}

const instantOf = (value: GDateTime) => (value.date ? dayStart(value.date).getTime() : Date.parse(value.dateTime!))
const newId = () => randomUUID().replace(/-/g, "")
const conflict = () =>
  new GoogleCalendarError("O evento foi alterado em outro lugar. Atualize a agenda e tente de novo.", "CONFLICT")

const sortCalendars = (calendars: AgendaCalendar[]) =>
  calendars.sort((a, b) => Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name, "pt-BR"))

/** Every calendar of the user's Google account — only to let them pick which ones are theirs (profile). */
async function allCalendarsOf({ gateway }: CalendarSession): Promise<AgendaCalendar[]> {
  return sortCalendars((await gateway.listCalendars()).map(toAgendaCalendar))
}

/** Whether the user registered this calendar (none registered: only their primary one). */
export function isCalendarAllowed(session: Pick<CalendarSession, "calendarIds" | "email">, calendarId: string) {
  if (session.calendarIds.length) {
    return session.calendarIds.includes(calendarId) || (calendarId === "primary" && session.calendarIds.includes(session.email))
  }
  return calendarId === "primary" || calendarId === session.email
}

function assertCalendarAllowed(session: CalendarSession, calendarId: string) {
  if (!isCalendarAllowed(session, calendarId)) {
    throw new GoogleCalendarError("Esta agenda não está entre as suas. Cadastre-a no seu perfil.", "FORBIDDEN")
  }
}

/** The calendars the Agenda offers: the ones the user registered (or just the primary). */
async function calendarsOf(session: CalendarSession): Promise<AgendaCalendar[]> {
  const calendars = await allCalendarsOf(session)
  return calendars.filter((c) => isCalendarAllowed(session, c.id) || (c.primary && isCalendarAllowed(session, "primary")))
}

async function writableOf(session: CalendarSession, calendarId: string) {
  const calendars = await calendarsOf(session)
  return calendars.find((c) => c.id === calendarId || (calendarId === "primary" && c.primary))?.writable ?? false
}

/** The event as the user saw it, refusing to act on one that changed meanwhile. */
async function loadEvent(session: CalendarSession, calendarId: string, eventId: string, etag?: string) {
  const event = await session.gateway.getEvent(calendarId, eventId)
  if (etag && event.etag && event.etag !== etag) throw conflict()
  return event
}

async function assertEditable(session: CalendarSession, calendarId: string, event: GEvent) {
  if (!toAgendaEvent(event, { id: calendarId, writable: await writableOf(session, calendarId) }).canEdit) {
    throw new GoogleCalendarError("Você não pode alterar este evento.", "FORBIDDEN")
  }
}

const seriesRecurrence = (form: AgendaEventForm): string[] | null =>
  buildRecurrence(form.recurrence, form.allDay, form.start.slice(0, 10)) ?? null

/** Applies to the whole series what the user changed on one occurrence (or on the event itself). */
function wholeSeriesPatch(master: GEvent, before: AgendaEventForm, after: AgendaEventForm): GEventWrite {
  const patch = contentPatch(master, before, after, newId())
  let moved: { start: string; end: string; allDay: boolean; dayDelta: number } | null = null
  if (timesChanged(before, after)) {
    moved = moveSeriesTimes(master, before, after)
    Object.assign(patch, timesOf(moved, master))
  }
  if (recurrenceChanged(before, after)) {
    patch.recurrence = seriesRecurrence({ ...after, start: moved?.start ?? toForm(master).start })
  } else if (moved?.dayDelta && master.recurrence) {
    patch.recurrence = shiftWeekdays(master.recurrence, moved.dayDelta)
  }
  return patch
}

const COPIED_FIELDS = [
  "summary",
  "description",
  "location",
  "attendees",
  "conferenceData",
  "attachments",
  "reminders",
  "visibility",
  "transparency",
  "colorId",
  "guestsCanModify",
  "guestsCanInviteOthers",
  "guestsCanSeeOtherGuests",
] as const

/**
 * "This and following": the Google API has no such operation, so a new series starts at this
 * occurrence and the old one is trimmed. If trimming fails the new series is removed.
 */
async function splitSeries(
  session: CalendarSession,
  input: UpdateEventInput,
  master: GEvent,
  occurrence: GEvent,
  before: AgendaEventForm
): Promise<{ eventId: string; icalUid?: string; warning?: string }> {
  const { gateway } = session
  const { calendarId, sendUpdates, form: after } = input
  const originalStart = occurrence.originalStartTime!
  const splitAt = instantOf(originalStart)
  const instances = await gateway.listInstances(calendarId, master.id, { showDeleted: true })
  const consumed = instances.filter((i) => i.originalStartTime && instantOf(i.originalStartTime) < splitAt).length

  const length = instantOf(master.end!) - instantOf(master.start!)
  const unchangedTimes: Pick<GEventWrite, "start" | "end"> = originalStart.date
    ? {
        start: { date: originalStart.date },
        end: { date: addDays(originalStart.date, diffDays(master.start!.date!, master.end!.date!)) },
      }
    : {
        start: { ...master.start, dateTime: originalStart.dateTime },
        end: { ...master.end, dateTime: new Date(splitAt + length).toISOString() },
      }

  const moved = timesChanged(before, after)
  const ruleChanged = recurrenceChanged(before, after)
  const recurrence = ruleChanged
    ? seriesRecurrence(after)
    : shiftWeekdays(
        continuationRule(master.recurrence!, consumed),
        diffDays(before.start.slice(0, 10), after.start.slice(0, 10))
      )

  const copy = Object.fromEntries(
    COPIED_FIELDS.flatMap((key) => (master[key] === undefined ? [] : [[key, master[key]]]))
  )
  const changes = contentPatch(master, before, after, newId())
  const body: GEventWrite = {
    ...(copy as GEventWrite),
    ...changes,
    ...(moved ? timesOf(after, master) : unchangedTimes),
    recurrence,
    id: newId(),
  }
  // `null` only means something in a patch; a new event just leaves the field out.
  const insert = Object.fromEntries(Object.entries(body).filter(([, value]) => value !== null)) as GEventWrite
  const created = await gateway.insertEvent(calendarId, insert, { sendUpdates })

  try {
    await gateway.patchEvent(
      calendarId,
      master.id,
      { recurrence: endBefore(master.recurrence!, originalStart) },
      { sendUpdates }
    )
  } catch (error) {
    await gateway
      .deleteEvent(calendarId, created.id, { sendUpdates })
      .catch((cleanup) => logger.warn("Série nova ficou órfã na agenda", { calendarId, eventId: created.id, error: (cleanup as Error).message }))
    throw error
  }

  const later = instances.filter(
    (i) => i.originalStartTime && instantOf(i.originalStartTime) >= splitAt && i.id !== occurrence.id
  )
  const cancelled = later.filter((i) => i.status === "cancelled")
  const modified = later.some(
    (i) =>
      i.status !== "cancelled" &&
      (instantOf(i.start!) !== instantOf(i.originalStartTime!) || i.summary !== master.summary)
  )
  let lostCancellations = moved || ruleChanged ? cancelled.length > 0 : false
  if (cancelled.length && !moved && !ruleChanged) {
    try {
      const fresh = await gateway.listInstances(calendarId, created.id)
      const skip = new Set(cancelled.map((i) => instantOf(i.originalStartTime!)))
      for (const instance of fresh.filter((i) => skip.has(instantOf(i.originalStartTime!)))) {
        await gateway.deleteEvent(calendarId, instance.id, { sendUpdates: "none" })
      }
    } catch {
      lostCancellations = true
    }
  }

  return {
    eventId: created.id,
    icalUid: created.iCalUID,
    warning:
      modified || lostCancellations
        ? "Alterações ou cancelamentos feitos em ocorrências posteriores não foram levados para a nova série. Confira no calendário."
        : undefined,
  }
}

async function allowedClient(ctx: RequestContext, clientId: string) {
  assertClientAllowed(clientId, ctx.allowedClientIds)
  const client = await prisma.client.findFirst({
    where: { id: clientId, organizationId: ctx.organizationId, deletedAt: null },
    select: { id: true },
  })
  if (!client) throw new Error("Cliente não encontrado")
}

const findLink = (organizationId: string, icalUid: string) =>
  prisma.calendarEventLink.findUnique({
    where: { organizationId_icalUid: { organizationId, icalUid } },
    include: { client: { select: { id: true, name: true, deletedAt: true } } },
  })

/** `null` removes the link. A link to a client outside the caller's access is never touched. */
async function saveLink(ctx: RequestContext, event: GEvent, calendarId: string, clientId: string | null) {
  const icalUid = event.iCalUID
  if (!icalUid) throw new Error("Este evento não pode ser ligado a um cliente")
  const existing = await findLink(ctx.organizationId, icalUid)
  if (existing && !existing.client.deletedAt) assertClientAllowed(existing.clientId, ctx.allowedClientIds)
  if (!clientId) {
    if (existing) await prisma.calendarEventLink.delete({ where: { id: existing.id } })
    return
  }
  await allowedClient(ctx, clientId)
  const data = { clientId, calendarId, googleEventId: event.recurringEventId ?? event.id }
  await prisma.calendarEventLink.upsert({
    where: { organizationId_icalUid: { organizationId: ctx.organizationId, icalUid } },
    update: data,
    create: { ...data, organizationId: ctx.organizationId, icalUid, createdByUserId: ctx.userId },
  })
}

export const agendaService = {
  listCalendars: calendarsOf,
  listAllCalendars: allCalendarsOf,

  async listEvents(session: CalendarSession, calendarIds: string[], from: string, to: string): Promise<EventsResult> {
    // A stale selection (a calendar the user un-registered) is simply left out.
    calendarIds = calendarIds.filter((calendarId) => isCalendarAllowed(session, calendarId))
    const calendars = await calendarsOf(session)
    const timeMin = dayStart(from).toISOString()
    const timeMax = dayStart(addDays(to, 1)).toISOString()
    const errors: EventsResult["errors"] = []
    const results = await mapWithConcurrency(calendarIds, CONCURRENCY, async (calendarId) => {
      try {
        const items = await session.gateway.listEvents(calendarId, { timeMin, timeMax, singleEvents: true })
        const writable = calendars.find((c) => c.id === calendarId)?.writable ?? false
        return items
          .filter((e) => e.status !== "cancelled" && e.start)
          .map((e) => toAgendaEvent(e, { id: calendarId, writable }))
      } catch (error) {
        // One unreadable calendar must not hide the others; a lost grant must.
        if (error instanceof GoogleCalendarError && (error.code === "REAUTH" || error.code === "NOT_CONNECTED"))
          throw error
        errors.push({ calendarId, message: (error as Error).message })
        return []
      }
    })
    return { events: results.flat(), errors }
  },

  async getDetail(
    ctx: RequestContext,
    session: CalendarSession,
    calendarId: string,
    eventId: string
  ): Promise<EventDetail> {
    assertCalendarAllowed(session, calendarId)
    const event = await session.gateway.getEvent(calendarId, eventId)
    const master = event.recurringEventId
      ? await session.gateway.getEvent(calendarId, event.recurringEventId).catch(() => null)
      : null
    const writable = await writableOf(session, calendarId)
    const link = event.iCalUID ? await findLink(ctx.organizationId, event.iCalUID) : null
    const live = link && !link.client.deletedAt ? link : null
    const visible = live && ctx.allowedClientIds.includes(live.clientId) ? live : null
    return {
      event: toAgendaEvent(event, { id: calendarId, writable }),
      form: toForm(event, master?.recurrence ?? event.recurrence),
      recurring: !!(event.recurringEventId || event.recurrence),
      client: visible ? { id: visible.client.id, name: visible.client.name } : null,
      clientHidden: !!live && !visible,
    }
  },

  async create(ctx: RequestContext, session: CalendarSession, input: CreateEventInput) {
    assertCalendarAllowed(session, input.calendarId)
    if (input.clientId) await allowedClient(ctx, input.clientId)
    const event = await session.gateway.insertEvent(input.calendarId, toInsertBody(input.form, newId()), {
      sendUpdates: input.sendUpdates,
    })
    if (input.clientId) await saveLink(ctx, event, input.calendarId, input.clientId)
    return { eventId: event.id }
  },

  async update(
    ctx: RequestContext,
    session: CalendarSession,
    input: UpdateEventInput
  ): Promise<{ eventId: string; warning?: string }> {
    const { calendarId, eventId, scope, form: after, sendUpdates } = input
    assertCalendarAllowed(session, calendarId)
    const { gateway } = session
    const event = await loadEvent(session, calendarId, eventId, input.etag)
    await assertEditable(session, calendarId, event)
    const master = event.recurringEventId ? await gateway.getEvent(calendarId, event.recurringEventId) : null
    const before = toForm(event, master?.recurrence ?? event.recurrence)

    const apply = async (target: string, patch: GEventWrite, etag?: string) => {
      if (Object.keys(patch).length) await gateway.patchEvent(calendarId, target, patch, { sendUpdates, etag })
      return { eventId: target }
    }

    if (!master) {
      const patch = contentPatch(event, before, after, newId())
      if (timesChanged(before, after)) Object.assign(patch, timesOf(after, event))
      if (recurrenceChanged(before, after)) patch.recurrence = seriesRecurrence(after)
      return apply(eventId, patch, event.etag)
    }

    if (scope === "this") {
      if (recurrenceChanged(before, after)) {
        throw new Error("Para mudar a repetição, salve em “Este e os próximos” ou “Todos”.")
      }
      const patch = contentPatch(event, before, after, newId())
      if (timesChanged(before, after)) Object.assign(patch, timesOf(after, event))
      return apply(eventId, patch, event.etag)
    }

    const isFirst = instantOf(event.originalStartTime!) === instantOf(master.start!)
    if (scope === "all" || isFirst) return apply(master.id, wholeSeriesPatch(master, before, after))

    const split = await splitSeries(session, input, master, event, before)
    if (split.icalUid && master.iCalUID) {
      const link = await findLink(ctx.organizationId, master.iCalUID)
      if (link) {
        const { clientId } = link
        await prisma.calendarEventLink.create({
          data: {
            organizationId: ctx.organizationId,
            clientId,
            icalUid: split.icalUid,
            calendarId,
            googleEventId: split.eventId,
            createdByUserId: ctx.userId,
          },
        })
      }
    }
    return { eventId: split.eventId, warning: split.warning }
  },

  async remove(ctx: RequestContext, session: CalendarSession, input: DeleteEventInput) {
    const { calendarId, eventId, scope, sendUpdates } = input
    assertCalendarAllowed(session, calendarId)
    const { gateway } = session
    const event = await loadEvent(session, calendarId, eventId, input.etag)
    const master = event.recurringEventId ? await gateway.getEvent(calendarId, event.recurringEventId) : null
    // The link goes only with the whole meeting, and only when its organizer removes it.
    const forget = async (removed: GEvent) => {
      if (removed.iCalUID && removed.organizer?.self) {
        await prisma.calendarEventLink.deleteMany({
          where: { organizationId: ctx.organizationId, icalUid: removed.iCalUID },
        })
      }
    }

    if (!master) {
      await gateway.deleteEvent(calendarId, eventId, { sendUpdates, etag: event.etag })
      return forget(event)
    }
    if (scope === "this") return gateway.deleteEvent(calendarId, eventId, { sendUpdates, etag: event.etag })
    if (scope === "all" || instantOf(event.originalStartTime!) === instantOf(master.start!)) {
      await gateway.deleteEvent(calendarId, master.id, { sendUpdates })
      return forget(master)
    }
    await assertEditable(session, calendarId, event)
    await gateway.patchEvent(
      calendarId,
      master.id,
      { recurrence: endBefore(master.recurrence!, event.originalStartTime!) },
      { sendUpdates }
    )
  },

  /** Answers the invite as the signed-in person, without touching the other guests. */
  async respond(session: CalendarSession, input: RespondInput) {
    const { calendarId, scope, response } = input
    assertCalendarAllowed(session, calendarId)
    let event = await session.gateway.getEvent(calendarId, input.eventId)
    if (scope === "all" && event.recurringEventId)
      event = await session.gateway.getEvent(calendarId, event.recurringEventId)
    const self = event.attendees?.find((attendee) => attendee.self)
    if (!self) throw new Error("Você não está na lista de convidados deste evento")
    await session.gateway.patchEvent(
      calendarId,
      event.id,
      { attendeesOmitted: true, attendees: [{ ...self, responseStatus: response }] },
      { sendUpdates: "all" }
    )
  },

  async setClient(ctx: RequestContext, session: CalendarSession, input: LinkClientInput) {
    // The identifier comes from Google, read with the user's own grant, never from the browser.
    assertCalendarAllowed(session, input.calendarId)
    const event = await session.gateway.getEvent(input.calendarId, input.eventId)
    await saveLink(ctx, event, input.calendarId, input.clientId)
  },

  async clientMeetings(ctx: RequestContext, session: CalendarSession, clientId: string, cursor?: string) {
    await allowedClient(ctx, clientId)
    const links = await prisma.calendarEventLink.findMany({
      // Each user sees the meetings they linked; admins see every link of the client.
      where: { organizationId: ctx.organizationId, clientId, ...ownerWhere(ctx) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: MEETINGS_PAGE + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    })
    const page = links.slice(0, MEETINGS_PAGE)
    const now = new Date().toISOString()

    const items = await mapWithConcurrency(page, CONCURRENCY, async (link): Promise<ClientMeeting> => {
      const base = { linkId: link.id, linkedAt: link.createdAt.toISOString() }
      for (const calendarId of new Set(["primary", link.calendarId].filter((id) => isCalendarAllowed(session, id)))) {
        try {
          const { gateway } = session
          const [next] = await gateway.listEvents(calendarId, {
            iCalUID: link.icalUid,
            singleEvents: true,
            timeMin: now,
            maxResults: 1,
          })
          const event = next ?? (await gateway.listEvents(calendarId, { iCalUID: link.icalUid, maxResults: 1 }))[0]
          if (!event?.start || event.status === "cancelled") continue
          return {
            ...base,
            accessible: true,
            title: event.summary || "(sem título)",
            start: event.start.dateTime ?? event.start.date ?? null,
            allDay: !!event.start.date,
            recurring: !!(event.recurringEventId || event.recurrence),
            upcoming: !!next,
            organizer: event.organizer?.displayName ?? event.organizer?.email ?? "",
            meetLink: meetLinkOf(event),
            htmlLink: event.htmlLink,
          }
        } catch (error) {
          if (!(error instanceof GoogleCalendarError) || !["NOT_FOUND", "FORBIDDEN"].includes(error.code)) throw error
        }
      }
      return {
        ...base,
        accessible: false,
        title: "",
        start: null,
        allDay: false,
        recurring: false,
        upcoming: false,
        organizer: "",
      }
    })

    return { items, nextCursor: links.length > MEETINGS_PAGE ? page[page.length - 1].id : null }
  },

  /** Guest suggestions: the organization directory plus the app's own contacts the user may see. */
  async searchPeople(ctx: RequestContext, session: CalendarSession, q: string): Promise<Person[]> {
    const match = { contains: q, mode: "insensitive" as const }
    const where = { organizationId: ctx.organizationId, deletedAt: null, status: true, email: { not: null } }
    const [directory, requesters, clients] = await Promise.all([
      session.directory ? session.gateway.searchPeople(q).catch(() => [] as Person[]) : Promise.resolve([] as Person[]),
      hasPermission(ctx.permissions, "requesters", "read")
        ? prisma.requester.findMany({
            where: { ...where, ...requesterScopeWhere(ctx), OR: [{ name: match }, { email: match }] },
            select: { name: true, email: true },
            take: 10,
          })
        : [],
      hasPermission(ctx.permissions, "clients", "read")
        ? prisma.client.findMany({
            where: { ...where, id: { in: ctx.allowedClientIds }, OR: [{ name: match }, { email: match }] },
            select: { name: true, email: true },
            take: 10,
          })
        : [],
    ])
    const people = new Map<string, Person>()
    for (const person of [...directory, ...requesters, ...clients]) {
      const email = person.email?.trim().toLowerCase()
      if (email?.includes("@") && !people.has(email)) people.set(email, { email, name: person.name ?? undefined })
    }
    return [...people.values()].slice(0, 20)
  },
}
