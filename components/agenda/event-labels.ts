import { formatDay, toDay, toTime } from "@/lib/agenda/dates"
import type { AgendaEvent } from "@/lib/agenda/events"
import { eventDays } from "@/lib/agenda/layout"

export const eventTitle = (event: Pick<AgendaEvent, "title">) => event.title || "(sem título)"

const longDay = (day: string) => formatDay(day, { weekday: "short", day: "2-digit", month: "short", year: "numeric" })

/** "09:00 – 10:00" or "Dia inteiro", without the date. */
export function timeRange(event: Pick<AgendaEvent, "allDay" | "start" | "end">): string {
  return event.allDay ? "Dia inteiro" : `${toTime(event.start)} – ${toTime(event.end)}`
}

export function whenLabel(event: Pick<AgendaEvent, "allDay" | "start" | "end">): string {
  const { first, last } = eventDays(event)
  if (event.allDay) return first === last ? `${longDay(first)} · Dia inteiro` : `${longDay(first)} até ${longDay(last)}`
  return toDay(event.start) === toDay(event.end)
    ? `${longDay(first)} · ${timeRange(event)}`
    : `${longDay(first)} ${toTime(event.start)} até ${longDay(toDay(event.end))} ${toTime(event.end)}`
}
