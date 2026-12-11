/** Which days each view shows and where events sit in them. Pure and client-safe. */
import { addDays, dayStart, diffDays, minutesOfDay, startOfWeek, toDay, toWall, wallToDate } from "@/lib/agenda/dates"
import type { AgendaEvent } from "@/lib/agenda/events"

export const AGENDA_VIEWS = [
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

export type AgendaView = (typeof AGENDA_VIEWS)[number]["value"]

export const isAgendaView = (value: string): value is AgendaView => AGENDA_VIEWS.some((view) => view.value === value)

const LIST_DAYS = 30
const MONTH_CELLS = 42

const span = (from: string, count: number) => Array.from({ length: count }, (_, index) => addDays(from, index))

export function viewDays(view: AgendaView, anchor: string): string[] {
  if (view === "week") return span(startOfWeek(anchor), 7)
  if (view === "month") return span(startOfWeek(`${anchor.slice(0, 7)}-01`), MONTH_CELLS)
  if (view === "list") return span(anchor, LIST_DAYS)
  return span(anchor, Number(view))
}

/** The anchor of the previous (-1) or next (1) page. */
export function shiftAnchor(view: AgendaView, anchor: string, direction: 1 | -1): string {
  if (view === "month") {
    const [year, month] = anchor.split("-").map(Number)
    return new Date(Date.UTC(year, month - 1 + direction, 1)).toISOString().slice(0, 10)
  }
  const days = view === "week" ? 7 : view === "list" ? LIST_DAYS : Number(view)
  return addDays(anchor, direction * days)
}

/** First and last day (inclusive) an event touches. */
export function eventDays(event: Pick<AgendaEvent, "allDay" | "start" | "end">): { first: string; last: string } {
  if (event.allDay) return { first: event.start, last: event.end }
  const first = toDay(event.start)
  // An event ending exactly at midnight does not belong to the next day.
  const last = toDay(new Date(Math.max(Date.parse(event.start), Date.parse(event.end) - 1)))
  return { first, last }
}

export const occursOn = (event: Pick<AgendaEvent, "allDay" | "start" | "end">, day: string) => {
  const { first, last } = eventDays(event)
  return first <= day && day <= last
}

export const compareEvents = (a: AgendaEvent, b: AgendaEvent) =>
  Number(b.allDay) - Number(a.allDay) || startMillis(a) - startMillis(b) || a.title.localeCompare(b.title, "pt-BR")

export const startMillis = (event: Pick<AgendaEvent, "allDay" | "start">) =>
  event.allDay ? dayStart(event.start).getTime() : Date.parse(event.start)

export type PlacedEvent = {
  event: AgendaEvent
  /** Minutes from the start of the day. */
  top: number
  bottom: number
  /** Position among the events overlapping this one. */
  column: number
  columns: number
}

/** Timed events of one day, side by side where they overlap. */
export function placeDay(events: AgendaEvent[], day: string, minMinutes = 20): PlacedEvent[] {
  const items = events
    .filter((event) => !event.allDay && occursOn(event, day))
    .map((event) => {
      const { first, last } = eventDays(event)
      const top = first < day ? 0 : minutesOfDay(event.start)
      const ends = last > day || toDay(event.end) > day ? 1440 : minutesOfDay(event.end)
      return { event, top, bottom: Math.min(1440, Math.max(ends, top + minMinutes)), column: 0, columns: 1 }
    })
    .sort((a, b) => a.top - b.top || b.bottom - a.bottom)

  let cluster: PlacedEvent[] = []
  let clusterEnd = 0
  let columnEnds: number[] = []
  const close = () => {
    for (const item of cluster) item.columns = columnEnds.length
    cluster = []
    columnEnds = []
  }
  for (const item of items) {
    if (cluster.length && item.top >= clusterEnd) close()
    const free = columnEnds.findIndex((end) => end <= item.top)
    item.column = free < 0 ? columnEnds.length : free
    columnEnds[item.column] = item.bottom
    clusterEnd = cluster.length ? Math.max(clusterEnd, item.bottom) : item.bottom
    cluster.push(item)
  }
  close()
  return items
}

/** A period picked on a grid, in the shape of `AgendaEventForm`. */
export type DragRange = { allDay: boolean; start: string; end: string }

/** A point of a grid. Without `minutes` it is a whole day (all-day row and month view). */
export type DragSlot = { day: string; minutes?: number }

export const DRAG_STEP = 15

/** Wall time `minutes` after the start of `day`; 1440 or more rolls over to the next days. */
const wallAt = (day: string, minutes: number) => {
  const pad = (value: number) => String(value).padStart(2, "0")
  return `${addDays(day, Math.floor(minutes / 1440))}T${pad(Math.floor((minutes % 1440) / 60))}:${pad(minutes % 60)}`
}

/** What dragging from `anchor` to `current` selects, in either direction. Both ends are included. */
export function dragRange(anchor: DragSlot, current: DragSlot): DragRange {
  if (anchor.minutes === undefined) {
    const [start, end] = [anchor.day, current.day].sort()
    return { allDay: true, start, end }
  }
  const snap = (slot: DragSlot) =>
    wallAt(slot.day, Math.floor(Math.min(1439, Math.max(0, slot.minutes ?? 0)) / DRAG_STEP) * DRAG_STEP)
  const [start, last] = [snap(anchor), snap(current)].sort()
  const [day, time] = last.split("T")
  const [hours, minutes] = time.split(":").map(Number)
  return { allDay: false, start, end: wallAt(day, hours * 60 + minutes + DRAG_STEP) }
}

/** A plain click on a time: one hour from that half hour. */
export function clickRange(day: string, minutes: number): DragRange {
  const start = Math.min(1410, Math.max(0, Math.floor(minutes / 30) * 30))
  return { allDay: false, start: wallAt(day, start), end: wallAt(day, start + 60) }
}

export const rangeTouches = (range: DragRange, day: string) =>
  range.start.slice(0, 10) <= day && day <= range.end.slice(0, 10)

/** Where a timed range sits in one day column, in minutes. */
export function draftSegment(range: DragRange, day: string): { top: number; bottom: number } | null {
  if (range.allDay || !rangeTouches(range, day)) return null
  const minutesOf = (wall: string) => Number(wall.slice(11, 13)) * 60 + Number(wall.slice(14, 16))
  const top = range.start.startsWith(day) ? minutesOf(range.start) : 0
  const bottom = range.end.startsWith(day) ? minutesOf(range.end) : 1440
  return bottom > top ? { top, bottom } : null
}

/** An all-day event is over once its last day is; a timed one, once it ends. */
export const isPast = (event: Pick<AgendaEvent, "allDay" | "start" | "end">, now: Date) =>
  event.allDay ? event.end < toDay(now) : Date.parse(event.end) <= now.getTime()

/** An event's period in the shape of `AgendaEventForm`. */
export const eventRange = ({ allDay, start, end }: Pick<AgendaEvent, "allDay" | "start" | "end">): DragRange =>
  allDay ? { allDay, start, end } : { allDay, start: toWall(start), end: toWall(end) }

/**
 * `range` carried by the same distance the pointer travelled, keeping its length. Between whole days
 * (all-day row, month view) the time of day stays; on the time grid it moves in `DRAG_STEP` steps.
 */
export function moveRange(range: DragRange, from: DragSlot, to: DragSlot): DragRange {
  const days = diffDays(from.day, to.day)
  const minutes =
    from.minutes === undefined || to.minutes === undefined
      ? 0
      : Math.round((to.minutes - from.minutes) / DRAG_STEP) * DRAG_STEP
  const shift = (value: string) => {
    if (range.allDay) return addDays(value, days)
    const moved = `${addDays(value.slice(0, 10), days)}${value.slice(10)}`
    return minutes ? toWall(new Date(wallToDate(moved).getTime() + minutes * 60_000)) : moved
  }
  return { allDay: range.allDay, start: shift(range.start), end: shift(range.end) }
}
