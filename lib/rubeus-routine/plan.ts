import { fromZonedTime } from "date-fns-tz"
import { appDayKey } from "@/lib/app-time"
import { errorFingerprint } from "@/lib/rubeus-logs/fingerprint"
import type { RubeusLogRow } from "@/lib/rubeus-logs/types"
import { APP_TIME_ZONE } from "@/utils/format"

/** Pure decisions of the daily Rubeus routine: when to run, which period and which details. */

const DAY_MS = 24 * 60 * 60 * 1000
export const MAX_WINDOW_DAYS = 30

const dayKeyShift = (key: string, days: number) =>
  new Date(Date.parse(`${key}T00:00:00.000Z`) + days * DAY_MS).toISOString().slice(0, 10)

/** Next "HH:mm" (app time zone) after `now`: today's if it hasn't passed yet. */
export function nextDailyRun(now: Date, time: string): Date {
  const today = appDayKey(now)
  const at = fromZonedTime(`${today}T${time}:00`, APP_TIME_ZONE)
  return at > now ? at : fromZonedTime(`${dayKeyShift(today, 1)}T${time}:00`, APP_TIME_ZONE)
}

/**
 * Period asked to Rubeus (`yyyy-MM-dd`). It starts on the day of the last successful search (that
 * day is read again; repeated logs are ignored) and ends tomorrow, so today is whole.
 */
export function routineWindow(
  now: Date,
  lastSuccessAt: Date | null,
  backfillDays: number
): { from: string; to: string } {
  const today = appDayKey(now)
  const oldest = dayKeyShift(today, -MAX_WINDOW_DAYS)
  const from = lastSuccessAt ? appDayKey(lastSuccessAt) : dayKeyShift(today, -backfillDays)
  return { from: from < oldest ? oldest : from, to: dayKeyShift(today, 1) }
}

/**
 * Which logs get `log-show`: one of each distinct error first (newest occurrence), then the rest,
 * newest first. `rows` already newest first; `fetched` are never asked again.
 */
export function pickDetails(
  rows: RubeusLogRow[],
  fetched: ReadonlySet<number>,
  limit: number
): { selected: RubeusLogRow[]; pending: number } {
  const candidates = rows.filter((r) => r.categories_id && !fetched.has(r.id))
  const seen = new Set<string>()
  const first: RubeusLogRow[] = []
  const rest: RubeusLogRow[] = []
  for (const row of candidates) {
    const key = errorFingerprint(row)
    ;(seen.has(key) ? rest : first).push(row)
    seen.add(key)
  }
  const selected = [...first, ...rest].slice(0, Math.max(limit, 0))
  return { selected, pending: candidates.length - selected.length }
}
