import { APP_TIME_ZONE } from "@/utils/format"

/** A half-open range of instants, for `timestamp` columns (UTC). Date-only columns keep `periodToDateRange`. */
export type InstantRange = { gte: Date; lt: Date }

const DAY_MS = 24 * 60 * 60 * 1000

const dayKeyFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" })

const offsetFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
})

/** How far the app's zone is from UTC at `instant`, in ms (negative west of Greenwich). */
function zoneOffset(instant: number): number {
  const parts = new Map(offsetFormatter.formatToParts(instant).map((p) => [p.type, Number(p.value)]))
  const local = Date.UTC(parts.get("year")!, parts.get("month")! - 1, parts.get("day")!, parts.get("hour")!, parts.get("minute")!, parts.get("second")!)
  return local - Math.floor(instant / 1000) * 1000
}

/** `yyyy-MM-dd` of the day `instant` falls on in the app's time zone. */
export function appDayKey(instant: Date): string {
  return dayKeyFormatter.format(instant)
}

/** The instant a calendar day (given as UTC midnight, the way date-only values are stored) starts in the app's zone. */
export function startOfAppDay(dateOnly: Date): Date {
  const utc = Date.UTC(dateOnly.getUTCFullYear(), dateOnly.getUTCMonth(), dateOnly.getUTCDate())
  return new Date(utc - zoneOffset(utc - zoneOffset(utc)))
}

/** A wall-clock time without zone ("2026-12-08 08:00:00") as the instant it happened in the app's zone. */
export function appLocalToInstant(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/.exec(value)
  if (!m) return null
  const utc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0))
  return new Date(utc - zoneOffset(utc - zoneOffset(utc)))
}

/** A calendar range (UTC midnights, from `periodToDateRange`) as the instants it covers in the app's zone. */
export function toInstantRange(range: { gte: Date; lt: Date }): InstantRange {
  return { gte: startOfAppDay(range.gte), lt: startOfAppDay(range.lt) }
}

/** Two calendar days (`yyyy-MM-dd`), both included, as instants in the app's zone. */
export function appDaysRange(from: string, to: string): InstantRange {
  return toInstantRange({
    gte: new Date(`${from}T00:00:00.000Z`),
    lt: new Date(new Date(`${to}T00:00:00.000Z`).getTime() + DAY_MS),
  })
}

/** The last `days` calendar days up to and including today, in the app's zone. */
export function lastAppDays(days: number, now: Date = new Date()): InstantRange {
  const today = new Date(`${appDayKey(now)}T00:00:00.000Z`).getTime()
  return toInstantRange({ gte: new Date(today - (days - 1) * DAY_MS), lt: new Date(today + DAY_MS) })
}

/** Every day of `range` up to today, as `yyyy-MM-dd`. */
export function appDayKeys(range: InstantRange, now: Date = new Date()): string[] {
  const end = Math.min(range.lt.getTime() - 1, now.getTime())
  if (end < range.gte.getTime()) return []
  const last = appDayKey(new Date(end))
  const keys: string[] = []
  for (let day = new Date(`${appDayKey(range.gte)}T00:00:00.000Z`).getTime(); ; day += DAY_MS) {
    const key = new Date(day).toISOString().slice(0, 10)
    if (key > last) return keys
    keys.push(key)
  }
}

export const dayLabel = (key: string) => `${key.slice(8, 10)}/${key.slice(5, 7)}`

/**
 * One row per day of the range, so a day without records shows as such instead of disappearing
 * (and being bridged by a line). `empty` fills those days. No rows at all stays empty, so the chart
 * keeps its "nothing in the period" message.
 */
export function fillDays<T extends object, E extends object>(
  rows: (T & { key: string })[],
  range: InstantRange,
  empty: E,
  now: Date = new Date()
): (({ day: string } & T) | ({ day: string } & E))[] {
  if (rows.length === 0) return []
  const byKey = new Map(rows.map((row) => [row.key, row]))
  return appDayKeys(range, now).map((key) => {
    const row = byKey.get(key)
    if (!row) return { day: dayLabel(key), ...empty }
    const values: Record<string, unknown> = { ...row }
    delete values.key
    return { day: dayLabel(key), ...(values as unknown as T) }
  })
}
