/**
 * Google event ⇄ what the Agenda screens use. Client-safe and pure: the server builds the DTOs and
 * the patches, the browser reads them.
 */
import { CALENDAR_COLORS, EVENT_COLORS } from "@/lib/agenda/colors"
import { addDays, agendaTimeZone, diffDays, toDay, toRfc3339, toWall, wallToDate } from "@/lib/agenda/dates"
import {
  NO_RECURRENCE,
  buildRecurrence,
  parseRecurrence,
  sameRecurrence,
  type RecurrenceForm,
} from "@/lib/agenda/recurrence"
import type { GAttendee, GCalendar, GDateTime, GEvent, GEventWrite, ResponseStatus } from "@/lib/google-calendar/types"

export type AgendaCalendar = {
  id: string
  name: string
  color: string
  primary: boolean
  /** Visible in the user's own Google Calendar. */
  selected: boolean
  writable: boolean
  timeZone?: string
}

export type AgendaAttendee = {
  email: string
  name?: string
  response: ResponseStatus
  organizer: boolean
  self: boolean
  optional: boolean
}

export type AgendaEvent = {
  id: string
  calendarId: string
  etag: string
  /** The event's own color; without one it takes the calendar's. */
  color?: string
  title: string
  description: string
  location: string
  allDay: boolean
  /** ISO instant, or `yyyy-MM-dd` when all-day. */
  start: string
  /** ISO instant, or the LAST day (inclusive) when all-day. */
  end: string
  recurringEventId?: string
  icalUid: string
  htmlLink?: string
  meetLink?: string
  attendees: AgendaAttendee[]
  organizerEmail?: string
  canEdit: boolean
  myResponse?: ResponseStatus
  eventType: NonNullable<GEvent["eventType"]>
  attachments: { title: string; url: string }[]
}

/** What the event form edits. */
export type AgendaEventForm = {
  title: string
  allDay: boolean
  /** Wall time (`yyyy-MM-ddTHH:mm`), or a day when all-day. */
  start: string
  /** Wall time, or the last day (inclusive) when all-day. */
  end: string
  location: string
  description: string
  guests: string[]
  meet: boolean
  recurrence: RecurrenceForm
}

const DEFAULT_COLOR = "#3b82f6"

export function toAgendaCalendar(calendar: GCalendar): AgendaCalendar {
  const background = calendar.backgroundColor?.toLowerCase() ?? ""
  const color = /^#[0-9a-f]{6}$/.test(background) ? (CALENDAR_COLORS[background] ?? background) : DEFAULT_COLOR
  return {
    id: calendar.id,
    name: calendar.summaryOverride || calendar.summary || calendar.id,
    color,
    primary: !!calendar.primary,
    selected: !!calendar.selected || !!calendar.primary,
    writable: calendar.accessRole === "owner" || calendar.accessRole === "writer",
    timeZone: calendar.timeZone,
  }
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " }

/** Google descriptions may be HTML. The app only ever shows and edits them as text. */
export function htmlToText(html: string | undefined): string {
  if (!html) return ""
  if (!/<\/?[a-z][^>]*>/i.test(html)) return html
  return html
    .replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, label: string) =>
      label.includes(href) ? label : `${label} (${href})`
    )
    .replace(/<li\b[^>]*>/gi, "\n• ")
    .replace(/<br\s*\/?>|<\/(p|div|ul|ol|h\d)>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#?\w+);/g, (match, name: string) => ENTITIES[name] ?? match)
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

export const isAllDay = (event: GEvent) => !!event.start?.date

export const meetLinkOf = (event: GEvent): string | undefined =>
  event.hangoutLink ??
  (event.conferenceData?.entryPoints as { entryPointType?: string; uri?: string }[] | undefined)?.find(
    (point) => point.entryPointType === "video"
  )?.uri

/** Only http(s) links ever become clickable (event data may come from anyone who sent an invite). */
const safeUrl = (url: string | undefined) => (url && /^https?:\/\//i.test(url) ? url : undefined)

export function toAgendaEvent(event: GEvent, calendar: { id: string; writable: boolean }): AgendaEvent {
  const allDay = isAllDay(event)
  const eventType = event.eventType ?? "default"
  const self = event.attendees?.find((attendee) => attendee.self)
  const start = allDay ? event.start!.date! : (event.start?.dateTime ?? "")
  const end = allDay ? addDays(event.end?.date ?? addDays(start, 1), -1) : (event.end?.dateTime ?? start)
  return {
    id: event.id,
    calendarId: calendar.id,
    etag: event.etag ?? "",
    color: EVENT_COLORS[event.colorId ?? ""],
    title: event.summary ?? "",
    description: htmlToText(event.description),
    location: event.location ?? "",
    allDay,
    start,
    end,
    recurringEventId: event.recurringEventId,
    icalUid: event.iCalUID ?? "",
    htmlLink: safeUrl(event.htmlLink),
    meetLink: safeUrl(meetLinkOf(event)),
    attendees: (event.attendees ?? [])
      .filter((attendee) => !attendee.resource)
      .map((attendee) => ({
        email: attendee.email,
        name: attendee.displayName,
        response: attendee.responseStatus ?? "needsAction",
        organizer: !!attendee.organizer,
        self: !!attendee.self,
        optional: !!attendee.optional,
      })),
    organizerEmail: event.organizer?.email,
    // Out-of-office, focus time and working location are read-only here.
    canEdit:
      calendar.writable && eventType === "default" && (event.organizer?.self !== false || !!event.guestsCanModify),
    myResponse: self?.responseStatus,
    eventType,
    attachments: (event.attachments ?? []).flatMap((file) => {
      const url = safeUrl(file.fileUrl)
      return url ? [{ title: file.title || "Anexo", url }] : []
    }),
  }
}

const guestEntries = (attendees: GAttendee[] | undefined) =>
  (attendees ?? []).filter((attendee) => !attendee.resource && !attendee.organizer)

export function toForm(event: GEvent, recurrence?: string[]): AgendaEventForm {
  const allDay = isAllDay(event)
  return {
    title: event.summary ?? "",
    allDay,
    start: allDay ? event.start!.date! : toWall(event.start!.dateTime!),
    end: allDay ? addDays(event.end!.date!, -1) : toWall(event.end!.dateTime!),
    location: event.location ?? "",
    description: htmlToText(event.description),
    guests: guestEntries(event.attendees).map((attendee) => attendee.email.toLowerCase()),
    meet: !!meetLinkOf(event),
    recurrence: recurrence ? parseRecurrence(recurrence) : { ...NO_RECURRENCE },
  }
}

export function timesOf(
  form: Pick<AgendaEventForm, "allDay" | "start" | "end">,
  /** The event being changed keeps its own zone: its repetition rule is read in it. */
  original?: Pick<GEvent, "start" | "end">
): { start: GDateTime; end: GDateTime } {
  if (form.allDay) {
    // `dateTime: null` clears the other shape when an event switches to all-day (and vice versa).
    return {
      start: { date: form.start, dateTime: null as unknown as undefined },
      end: { date: addDays(form.end, 1), dateTime: null as unknown as undefined },
    }
  }
  const time = (wall: string, zone: string | undefined): GDateTime => ({
    dateTime: toRfc3339(wallToDate(wall)),
    timeZone: zone ?? agendaTimeZone(),
    date: null as unknown as undefined,
  })
  return { start: time(form.start, original?.start?.timeZone), end: time(form.end, original?.end?.timeZone) }
}

export const meetRequest = (requestId: string) => ({
  createRequest: { requestId, conferenceSolutionKey: { type: "hangoutsMeet" } },
})

/** Body of a new event. */
export function toInsertBody(form: AgendaEventForm, requestId: string): GEventWrite {
  const startDay = form.start.slice(0, 10)
  const recurrence = buildRecurrence(form.recurrence, form.allDay, startDay)
  return {
    summary: form.title,
    location: form.location || undefined,
    description: form.description || undefined,
    ...timesOf(form),
    attendees: form.guests.length ? form.guests.map((email) => ({ email })) : undefined,
    conferenceData: form.meet ? meetRequest(requestId) : undefined,
    recurrence,
  }
}

/**
 * Only what the user changed between `before` and `after` — a patched array replaces the whole
 * array on Google, and untouched HTML descriptions must stay HTML. Times and recurrence are left to
 * the caller, which knows which occurrence they apply to.
 */
export function contentPatch(
  event: GEvent,
  before: AgendaEventForm,
  after: AgendaEventForm,
  requestId: string
): GEventWrite {
  const patch: GEventWrite = {}
  if (after.title !== before.title) patch.summary = after.title
  if (after.location !== before.location) patch.location = after.location
  if (after.description !== before.description) patch.description = after.description

  const wanted = after.guests.map((email) => email.toLowerCase())
  const had = before.guests
  if (wanted.length !== had.length || wanted.some((email) => !had.includes(email))) {
    const current = new Map((event.attendees ?? []).map((attendee) => [attendee.email.toLowerCase(), attendee]))
    const kept = (event.attendees ?? []).filter((attendee) => attendee.resource || attendee.organizer)
    const keptEmails = new Set(kept.map((attendee) => attendee.email.toLowerCase()))
    patch.attendees = [
      ...kept,
      ...wanted.filter((email) => !keptEmails.has(email)).map((email) => current.get(email) ?? { email }),
    ]
  }

  if (after.meet !== before.meet) patch.conferenceData = after.meet ? meetRequest(requestId) : null
  return patch
}

export const timesChanged = (before: AgendaEventForm, after: AgendaEventForm) =>
  before.allDay !== after.allDay || before.start !== after.start || before.end !== after.end

export const recurrenceChanged = (before: AgendaEventForm, after: AgendaEventForm) =>
  !sameRecurrence(before.recurrence, after.recurrence)

/**
 * Applies to the series master the same move the user made on one occurrence: copying the
 * occurrence's date would drop every earlier occurrence.
 */
export function moveSeriesTimes(
  master: GEvent,
  before: AgendaEventForm,
  after: AgendaEventForm
): { start: string; end: string; allDay: boolean; dayDelta: number } {
  const masterForm = toForm(master)
  const dayDelta = diffDays(before.start.slice(0, 10), after.start.slice(0, 10))
  const startDay = addDays(masterForm.start.slice(0, 10), dayDelta)
  const spanDays = diffDays(after.start.slice(0, 10), after.end.slice(0, 10))
  const endDay = addDays(startDay, spanDays)
  return after.allDay
    ? { allDay: true, start: startDay, end: endDay, dayDelta }
    : {
        allDay: false,
        start: `${startDay}T${after.start.slice(11)}`,
        end: `${endDay}T${after.end.slice(11)}`,
        dayDelta,
      }
}

export const eventDay = (event: Pick<AgendaEvent, "allDay" | "start">) =>
  event.allDay ? event.start : toDay(event.start)

export const RESPONSE_LABELS: Record<ResponseStatus, string> = {
  accepted: "Aceitou",
  declined: "Recusou",
  tentative: "Talvez",
  needsAction: "Sem resposta",
}

export const EVENT_TYPE_LABELS: Record<AgendaEvent["eventType"], string> = {
  default: "Evento",
  outOfOffice: "Fora do escritório",
  focusTime: "Horário de foco",
  workingLocation: "Local de trabalho",
  birthday: "Aniversário",
  fromGmail: "Do Gmail",
}
