/**
 * In-memory Google Calendar for development and tests (GOOGLE_CALENDAR_FAKE=true, refused in
 * production). Mirrors the behaviour the Agenda relies on: series expansion, per-occurrence
 * exceptions, etags, partial patches and free/busy. Data lives in the process and is lost on restart.
 */
import { randomUUID } from "node:crypto"
import { addDays, dayStart, diffDays, toDay, toRfc3339, toWall, wallToDate, weekdayOf } from "@/lib/agenda/dates"
import { occurrenceDays } from "@/lib/agenda/recurrence"
import {
  GoogleCalendarError,
  type CalendarGateway,
  type GCalendar,
  type GDateTime,
  type GEvent,
  type GEventWrite,
} from "@/lib/google-calendar/types"

export const isFakeGoogle = () => process.env.GOOGLE_CALENDAR_FAKE === "true" && process.env.NODE_ENV !== "production"

type Store = {
  /** calendarId → eventId → single event or series master. */
  events: Map<string, Map<string, GEvent>>
  /** calendarId → occurrenceId → exception (possibly cancelled). */
  exceptions: Map<string, Map<string, GEvent>>
  calendars: GCalendar[]
}

const COLLEAGUES = [
  { email: "ana.souza@exemplo.test", name: "Ana Souza", color: "#16a34a" },
  { email: "bruno.lima@exemplo.test", name: "Bruno Lima", color: "#d97706" },
]

const globalStore = globalThis as unknown as { fakeGoogleCalendars?: Map<string, Store> }
const stores = (globalStore.fakeGoogleCalendars ??= new Map<string, Store>())

export const resetFakeCalendars = () => stores.clear()

const newEtag = () => `"${randomUUID()}"`
const instant = (value: GDateTime) => (value.date ? dayStart(value.date).getTime() : Date.parse(value.dateTime!))

const stamp = (day: string, master: GEvent) =>
  master.start!.date
    ? day.replace(/-/g, "")
    : wallToDate(`${day}T${toWall(master.start!.dateTime!).slice(11)}`)
        .toISOString()
        .replace(/[-:]/g, "")
        .replace(/\.\d{3}/, "")

/** The occurrence of `master` on `day`, before any exception. */
function occurrence(master: GEvent, day: string): GEvent {
  const allDay = !!master.start!.date
  const length = instant(master.end!) - instant(master.start!)
  const start: GDateTime = allDay
    ? { date: day }
    : { ...master.start, dateTime: toRfc3339(wallToDate(`${day}T${toWall(master.start!.dateTime!).slice(11)}`)) }
  const end: GDateTime = allDay
    ? { date: addDays(day, diffDays(master.start!.date!, master.end!.date!)) }
    : { ...master.end, dateTime: toRfc3339(new Date(Date.parse(start.dateTime!) + length)) }
  const rest = structuredClone(master)
  delete rest.recurrence
  return {
    ...rest,
    id: `${master.id}_${stamp(day, master)}`,
    recurringEventId: master.id,
    originalStartTime: start,
    start,
    end,
  }
}

function expand(store: Store, calendarId: string, master: GEvent, lastDay: string): GEvent[] {
  const startDay = master.start!.date ?? toDay(master.start!.dateTime!)
  // A timed UNTIL cuts at an instant, not at the end of its day.
  const until = master.recurrence!.join(";").match(/UNTIL=(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z/)
  const lastInstant = until
    ? Date.parse(`${until[1]}-${until[2]}-${until[3]}T${until[4]}:${until[5]}:${until[6]}Z`)
    : Infinity
  return occurrenceDays(master.recurrence!, startDay, lastDay)
    .map((day) => occurrence(master, day))
    .filter((base) => instant(base.start!) <= lastInstant)
    .map((base) => store.exceptions.get(calendarId)?.get(base.id) ?? base)
}

function apply(event: GEvent, body: GEventWrite): GEvent {
  const next = structuredClone(event) as Record<string, unknown>
  for (const [key, value] of Object.entries(body)) {
    if (value === undefined) continue
    if (value === null) delete next[key]
    else if (key === "attendees" && body.attendeesOmitted) {
      const updates = new Map((value as GEvent["attendees"])!.map((a) => [a.email.toLowerCase(), a]))
      next.attendees = (event.attendees ?? []).map((a) => ({ ...a, ...updates.get(a.email.toLowerCase()) }))
    } else if (key === "start" || key === "end") {
      next[key] = Object.fromEntries(Object.entries(value as GDateTime).filter(([, v]) => v != null))
    } else if (key !== "attendeesOmitted") next[key] = structuredClone(value)
  }
  const request = (next.conferenceData as { createRequest?: unknown } | undefined)?.createRequest
  if (request) {
    const code = randomUUID().slice(0, 12)
    next.hangoutLink = `https://meet.google.com/${code}`
    next.conferenceData = { entryPoints: [{ entryPointType: "video", uri: next.hangoutLink }] }
  } else if (body.conferenceData === null) delete next.hangoutLink
  else {
    const video = (next.conferenceData as { entryPoints?: { uri?: string }[] } | undefined)?.entryPoints?.[0]?.uri
    if (video) next.hangoutLink = video
  }
  next.etag = newEtag()
  return next as unknown as GEvent
}

function seed(userEmail: string): Store {
  const store: Store = {
    events: new Map(),
    exceptions: new Map(),
    calendars: [
      {
        id: userEmail,
        summary: userEmail,
        primary: true,
        selected: true,
        accessRole: "owner",
        backgroundColor: "#2563eb",
        timeZone: "America/Sao_Paulo",
      },
      ...COLLEAGUES.map((c) => ({
        id: c.email,
        summary: c.name,
        accessRole: "reader" as const,
        backgroundColor: c.color,
      })),
    ],
  }
  const today = toDay(new Date())
  const monday = addDays(today, -((weekdayOf(today) + 6) % 7))
  const add = (calendarId: string, day: string, from: string, to: string, extra: GEvent | Omit<GEvent, "id">) => {
    const id = randomUUID().replace(/-/g, "")
    const events = store.events.get(calendarId) ?? new Map<string, GEvent>()
    events.set(id, {
      status: "confirmed",
      eventType: "default",
      organizer: { email: calendarId, self: true },
      iCalUID: `${id}@google.com`,
      htmlLink: "https://calendar.google.com/",
      etag: newEtag(),
      start: { dateTime: toRfc3339(wallToDate(`${day}T${from}`)), timeZone: "America/Sao_Paulo" },
      end: { dateTime: toRfc3339(wallToDate(`${day}T${to}`)), timeZone: "America/Sao_Paulo" },
      ...extra,
      id,
    })
    store.events.set(calendarId, events)
  }
  const me = { email: userEmail, self: true, organizer: true, responseStatus: "accepted" as const }

  add(userEmail, monday, "09:00", "09:15", {
    summary: "Alinhamento diário",
    recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR"],
    hangoutLink: "https://meet.google.com/exemplo-diario",
    attendees: [me, { email: COLLEAGUES[0].email, displayName: COLLEAGUES[0].name, responseStatus: "accepted" }],
  } as Omit<GEvent, "id">)
  add(userEmail, today, "14:00", "15:00", {
    summary: "Reunião de projeto",
    description: "<p>Pauta:</p><ul><li>Cronograma</li><li>Pendências</li></ul>",
    organizer: { email: COLLEAGUES[1].email, self: false },
    hangoutLink: "https://meet.google.com/exemplo-projeto",
    attendees: [
      { email: COLLEAGUES[1].email, displayName: COLLEAGUES[1].name, organizer: true, responseStatus: "accepted" },
      { email: userEmail, self: true, responseStatus: "needsAction" },
    ],
  } as Omit<GEvent, "id">)
  add(userEmail, today, "12:00", "13:00", { summary: "Almoço", eventType: "outOfOffice", colorId: "11" } as Omit<GEvent, "id">)
  for (let offset = 0; offset < 5; offset++) {
    add(COLLEAGUES[0].email, addDays(monday, offset), "10:00", "11:30", { summary: "Atendimento" } as Omit<
      GEvent,
      "id"
    >)
    add(COLLEAGUES[1].email, addDays(monday, offset), "15:00", "16:00", { summary: "Treinamento" } as Omit<
      GEvent,
      "id"
    >)
  }
  return store
}

export function createFakeGateway(userEmail: string): CalendarGateway {
  let store = stores.get(userEmail)
  if (!store) stores.set(userEmail, (store = seed(userEmail)))
  const data = store

  const resolve = (calendarId: string) => (calendarId === "primary" ? userEmail : calendarId)
  const notFound = () => new GoogleCalendarError("Evento ou agenda não encontrado no Google.", "NOT_FOUND", 404)

  function eventsOf(calendarId: string) {
    const id = resolve(calendarId)
    if (!data.calendars.some((c) => c.id === id)) throw notFound()
    const events = data.events.get(id) ?? new Map<string, GEvent>()
    data.events.set(id, events)
    return events
  }

  function writable(calendarId: string) {
    const calendar = data.calendars.find((c) => c.id === resolve(calendarId))
    if (calendar?.accessRole !== "owner" && calendar?.accessRole !== "writer") {
      throw new GoogleCalendarError("O Google não permite essa ação nesta agenda.", "FORBIDDEN", 403)
    }
  }

  function find(calendarId: string, eventId: string): { event: GEvent; master?: GEvent } {
    const events = eventsOf(calendarId)
    const direct = events.get(eventId)
    if (direct) return { event: direct }
    const exception = data.exceptions.get(resolve(calendarId))?.get(eventId)
    const master = events.get(eventId.slice(0, eventId.lastIndexOf("_")))
    if (!master?.recurrence) throw notFound()
    if (exception) {
      if (exception.status === "cancelled") throw notFound()
      return { event: exception, master }
    }
    const event = expand(data, resolve(calendarId), master, addDays(toDay(new Date()), 800)).find(
      (e) => e.id === eventId
    )
    if (!event) throw notFound()
    return { event, master }
  }

  function setException(calendarId: string, event: GEvent) {
    const id = resolve(calendarId)
    const exceptions = data.exceptions.get(id) ?? new Map<string, GEvent>()
    exceptions.set(event.id, event)
    data.exceptions.set(id, exceptions)
  }

  const checkEtag = (event: GEvent, etag?: string) => {
    if (etag && event.etag !== etag) {
      throw new GoogleCalendarError(
        "O evento foi alterado em outro lugar. Atualize a agenda e tente de novo.",
        "CONFLICT",
        412
      )
    }
  }

  const list: CalendarGateway["listEvents"] = async (calendarId, query) => {
    const min = query.timeMin ? Date.parse(query.timeMin) : 0
    const max = query.timeMax ? Date.parse(query.timeMax) : dayStart(addDays(toDay(new Date()), 400)).getTime()
    const result: GEvent[] = []
    for (const event of eventsOf(calendarId).values()) {
      if (query.iCalUID && event.iCalUID !== query.iCalUID) continue
      const expanded =
        event.recurrence && query.singleEvents
          ? expand(data, resolve(calendarId), event, toDay(new Date(max)))
          : [event]
      for (const item of expanded) {
        if (item.status === "cancelled" && !query.showDeleted) continue
        if (item.recurrence || (instant(item.end!) > min && instant(item.start!) < max))
          result.push(structuredClone(item))
      }
    }
    return result.sort((a, b) => instant(a.start!) - instant(b.start!)).slice(0, query.maxResults)
  }

  return {
    listCalendars: async () => structuredClone(data.calendars),
    listEvents: list,

    getEvent: async (calendarId, eventId) => structuredClone(find(calendarId, eventId).event),

    async listInstances(calendarId, eventId, query) {
      const { event } = find(calendarId, eventId)
      return structuredClone(
        expand(data, resolve(calendarId), event, addDays(toDay(new Date()), 800)).filter(
          (item) => query?.showDeleted || item.status !== "cancelled"
        )
      )
    },

    async insertEvent(calendarId, body) {
      writable(calendarId)
      const id = body.id ?? randomUUID().replace(/-/g, "")
      if (eventsOf(calendarId).has(id)) throw new GoogleCalendarError("Evento já existe.", "CONFLICT", 409)
      const event = apply(
        {
          id,
          status: "confirmed",
          eventType: "default",
          iCalUID: `${id}@google.com`,
          htmlLink: "https://calendar.google.com/",
          organizer: { email: resolve(calendarId), self: true },
        },
        { ...body, id, iCalUID: undefined }
      )
      eventsOf(calendarId).set(id, event)
      return structuredClone(event)
    },

    async patchEvent(calendarId, eventId, body, { etag }) {
      const { event, master } = find(calendarId, eventId)
      // Guests may always answer an invite on their own calendar.
      writable(calendarId)
      checkEtag(event, etag)
      const next = apply(event, body)
      if (master) setException(calendarId, next)
      else eventsOf(calendarId).set(eventId, next)
      return structuredClone(next)
    },

    async deleteEvent(calendarId, eventId, { etag }) {
      writable(calendarId)
      const { event, master } = find(calendarId, eventId)
      checkEtag(event, etag)
      if (master) setException(calendarId, { ...event, status: "cancelled", etag: newEtag() })
      else eventsOf(calendarId).delete(eventId)
    },

    async freeBusy(emails, timeMin, timeMax) {
      const result: Awaited<ReturnType<CalendarGateway["freeBusy"]>> = {}
      for (const email of emails) {
        if (!data.calendars.some((c) => c.id === email)) {
          result[email] = { busy: [], error: "notFound" }
          continue
        }
        const events = await list(email, { timeMin, timeMax, singleEvents: true })
        result[email] = {
          busy: events
            .filter((e) => e.transparency !== "transparent" && e.start?.dateTime)
            .map((e) => ({ start: e.start!.dateTime!, end: e.end!.dateTime! })),
        }
      }
      return result
    },

    async searchPeople(query) {
      const text = query.toLowerCase()
      return COLLEAGUES.filter((c) => `${c.name} ${c.email}`.toLowerCase().includes(text)).map(({ email, name }) => ({
        email,
        name,
      }))
    },
  }
}
