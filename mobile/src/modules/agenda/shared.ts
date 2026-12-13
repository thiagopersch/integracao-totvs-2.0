/**
 * Agenda (web app/(dashboard)/operations/agenda): types of the "agenda.*" procedures, the view
 * periods (lib/agenda/layout.ts) and the choices kept on the device (view, time zone, dim past).
 * Events arrive with their labels already formatted in the chosen zone (server side).
 */
import * as SecureStore from "expo-secure-store"
import { useCallback, useEffect, useState } from "react"

import { MONTH_NAMES, MONTH_SHORT, addDaysYmd, capitalize, splitYmd, weekdayOf } from "@/lib/format"

export type ResponseStatus = "accepted" | "declined" | "tentative" | "needsAction"

export type AgendaStatus = {
  configured: boolean
  connected: boolean
  needsReauth: boolean
  email: string | null
  directory: boolean
  canConfigure: boolean
  can: { create: boolean; update: boolean; delete: boolean; clients: boolean }
}

export type AgendaCalendar = {
  id: string
  name: string
  color: string
  primary: boolean
  selected: boolean
  writable: boolean
  timeZone?: string
}

export type Attendee = {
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
  color?: string
  title: string
  description: string
  location: string
  allDay: boolean
  start: string
  end: string
  recurringEventId?: string
  icalUid: string
  htmlLink?: string
  meetLink?: string
  attendees: Attendee[]
  organizerEmail?: string
  canEdit: boolean
  myResponse?: ResponseStatus
  eventType: "default" | "outOfOffice" | "focusTime" | "workingLocation" | "birthday" | "fromGmail"
  attachments: { title: string; url: string }[]
  past: boolean
  labels: { day: string; first: string; last: string; time: string; when: string }
}

export type Frequency = "none" | "daily" | "weekly" | "monthly" | "yearly" | "custom"
export const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const
export type Weekday = (typeof WEEKDAYS)[number]
export const WEEKDAY_LABELS: Record<Weekday, string> = {
  SU: "Dom",
  MO: "Seg",
  TU: "Ter",
  WE: "Qua",
  TH: "Qui",
  FR: "Sex",
  SA: "Sáb",
}

export type Recurrence = {
  freq: Frequency
  interval: number
  byDay: Weekday[]
  ends: "never" | "until" | "count"
  until: string
  count: number
}

export const NO_RECURRENCE: Recurrence = { freq: "none", interval: 1, byDay: [], ends: "never", until: "", count: 10 }

/** What the event form edits: wall time "yyyy-MM-ddTHH:mm", or a day when all-day. */
export type EventForm = {
  title: string
  allDay: boolean
  start: string
  end: string
  location: string
  description: string
  guests: string[]
  meet: boolean
  recurrence: Recurrence
}

export type EventDetail = {
  event: AgendaEvent
  form: EventForm
  recurring: boolean
  client: { id: string; name: string } | null
  clientHidden: boolean
  recurrenceLabel: string | null
}

export type ClientOption = { id: string; name: string; color?: string; active: boolean }
export type Person = { email: string; name?: string }
export type EventScope = "this" | "following" | "all"
export type SendUpdates = "all" | "none"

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

export const DEFAULT_COLOR = "#3b82f6"
export const COLLEAGUE_COLORS = ["#8e24aa", "#00897b", "#f4511e", "#6d4c41", "#3949ab", "#c0ca33", "#d81b60", "#546e7a"]
export const MAX_CALENDARS = 30
export const eventTitle = (event: { title: string }) => event.title || "(sem título)"

export const VIEWS = [
  { value: "1", label: "1 dia" },
  { value: "2", label: "2 dias" },
  { value: "3", label: "3 dias" },
  { value: "4", label: "4 dias" },
  { value: "5", label: "5 dias" },
  { value: "6", label: "6 dias" },
  { value: "7", label: "7 dias" },
  { value: "week", label: "Semana" },
  { value: "month", label: "Mês" },
  { value: "list", label: "Lista" },
] as const

export type AgendaView = (typeof VIEWS)[number]["value"]

const LIST_DAYS = 30
const MONTH_CELLS = 42

const span = (from: string, count: number) => Array.from({ length: count }, (_, i) => addDaysYmd(from, i))
const startOfWeek = (day: string) => addDaysYmd(day, -weekdayOf(day))

export function viewDays(view: AgendaView, anchor: string): string[] {
  if (view === "week") return span(startOfWeek(anchor), 7)
  if (view === "month") return span(startOfWeek(`${anchor.slice(0, 7)}-01`), MONTH_CELLS)
  if (view === "list") return span(anchor, LIST_DAYS)
  return span(anchor, Number(view))
}

export function shiftAnchor(view: AgendaView, anchor: string, direction: 1 | -1): string {
  if (view === "month") {
    const [year, month] = splitYmd(anchor)
    return new Date(Date.UTC(year, month - 1 + direction, 1)).toISOString().slice(0, 10)
  }
  const days = view === "week" ? 7 : view === "list" ? LIST_DAYS : Number(view)
  return addDaysYmd(anchor, direction * days)
}

const short = (day: string, withYear: boolean) => {
  const [y, m, d] = splitYmd(day)
  return `${d} ${MONTH_SHORT[m - 1]}${withYear ? ` ${y}` : ""}`
}

export function periodTitle(view: AgendaView, anchor: string, days: string[]) {
  const [year, month] = splitYmd(anchor)
  if (view === "month") return `${capitalize(MONTH_NAMES[month - 1])} de ${year}`
  const [first, last] = [days[0], days[days.length - 1]]
  return first === last ? short(first, true) : `${short(first, false)} – ${short(last, true)}`
}

// ---------- Choices kept on the device ----------

type Prefs = { view: AgendaView; zone: string; dimPast: boolean }
const STORAGE_KEY = "agenda.prefs"
/** Phones open on a single day until the person picks something else (same as the web). */
const DEFAULT_PREFS: Prefs = { view: "1", zone: "", dimPast: false }

export function useAgendaPrefs() {
  const [prefs, setPrefs] = useState<Prefs | null>(null)
  useEffect(() => {
    SecureStore.getItemAsync(STORAGE_KEY)
      .then((raw) => {
        const saved = raw ? (JSON.parse(raw) as Partial<Prefs>) : {}
        setPrefs({
          ...DEFAULT_PREFS,
          ...saved,
          view: VIEWS.some((v) => v.value === saved.view) ? saved.view! : DEFAULT_PREFS.view,
        })
      })
      .catch(() => setPrefs(DEFAULT_PREFS))
  }, [])
  const update = useCallback((patch: Partial<Prefs>) => {
    setPrefs((current) => {
      const next = { ...(current ?? DEFAULT_PREFS), ...patch }
      SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(next)).catch(() => undefined)
      return next
    })
  }, [])
  return { prefs, update }
}
