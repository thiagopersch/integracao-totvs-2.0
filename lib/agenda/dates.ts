/**
 * Date helpers for the Agenda. Client-safe. Two shapes travel around: a "day" (`yyyy-MM-dd`) for
 * all-day events and a "wall time" (`yyyy-MM-ddTHH:mm`) in the Agenda's time zone for timed ones —
 * independent of the browser's or the server's own time zone.
 */
import { formatInTimeZone, fromZonedTime } from "date-fns-tz"
import { APP_TIME_ZONE } from "@/utils/format"

export const DEFAULT_TIME_ZONE = APP_TIME_ZONE
/** Carries the zone on screen to the server, so both compute the same times. */
export const TIME_ZONE_COOKIE = "agenda-tz"
const DAY_MS = 86_400_000

const knownZones = new Set<string>()

export function isTimeZone(zone: string): boolean {
  if (knownZones.has(zone)) return true
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone })
    knownZones.add(zone)
    return true
  } catch {
    return false
  }
}

/** Set by `lib/agenda/zone-context.ts`. A plain global keeps this module free of Node imports. */
type ZoneGlobal = { agendaZone?: { getStore(): string | undefined } }

const cookieZone = () => {
  const value = document.cookie.match(new RegExp(`(?:^|; )${TIME_ZONE_COOKIE}=([^;]*)`))?.[1]
  return value && decodeURIComponent(value)
}

/** The browser's choice (cookie) or, on the server, the one of the request being handled. */
export function agendaTimeZone(): string {
  const zone = typeof document === "undefined" ? (globalThis as ZoneGlobal).agendaZone?.getStore() : cookieZone()
  return zone && isTimeZone(zone) ? zone : DEFAULT_TIME_ZONE
}

export const wallToDate = (wall: string): Date => fromZonedTime(wall, agendaTimeZone())

export const toWall = (date: Date | string): string => formatInTimeZone(date, agendaTimeZone(), "yyyy-MM-dd'T'HH:mm")

export const toDay = (date: Date | string): string => formatInTimeZone(date, agendaTimeZone(), "yyyy-MM-dd")

/** `HH:mm` in the Agenda's time zone. */
export const toTime = (date: Date | string): string => formatInTimeZone(date, agendaTimeZone(), "HH:mm")

/** RFC 3339 with the zone's offset. */
export const toRfc3339 = (date: Date): string => formatInTimeZone(date, agendaTimeZone(), "yyyy-MM-dd'T'HH:mm:ssXXX")

const dayToUtc = (day: string) => Date.parse(`${day}T00:00:00Z`)

export const addDays = (day: string, amount: number): string =>
  new Date(dayToUtc(day) + amount * DAY_MS).toISOString().slice(0, 10)

export const diffDays = (from: string, to: string): number => Math.round((dayToUtc(to) - dayToUtc(from)) / DAY_MS)

/** 0 = Sunday. */
export const weekdayOf = (day: string): number => new Date(dayToUtc(day)).getUTCDay()

/** Sunday of the day's week. */
export const startOfWeek = (day: string): string => addDays(day, -weekdayOf(day))

export const minutesOfDay = (date: Date | string): number => {
  const [hours, minutes] = toTime(date).split(":").map(Number)
  return hours * 60 + minutes
}

/** The instant a day starts in the Agenda's time zone. */
export const dayStart = (day: string): Date => wallToDate(`${day}T00:00`)

export function formatDay(day: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", ...options }).format(new Date(`${day}T00:00:00Z`))
}
