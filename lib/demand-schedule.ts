/**
 * Start/end of a demand, which may end on the day after it starts (at most 24h). One that crosses
 * into another month is saved as two demands, so every sum by `Demand.date` gets each month's hours.
 * Dates are "YYYY-MM-DD" and times "HH:mm", kept as UTC wall-clock values like the stored columns.
 */
import { parseYmd, toYmd } from "@/lib/demand-recurrence"

export const MAX_DEMAND_MINUTES = 24 * 60
const DAY_MS = 86_400_000

export type Schedule = { date: string; startTime: string; endDate?: string; endTime: string }
export type SchedulePart = { date: string; startTime: string; endDate: string; endTime: string; minutes: number }
/** Times of a demand independent of its date — what a repeat copies to each occurrence. */
export type DemandHours = { startTime: string; endTime: string; dayOffset: number }

export function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number)
  return hours * 60 + minutes
}

/** "HH:mm" of a stored time. */
export function toTimeValue(date: Date | null): string | undefined {
  if (!date) return undefined
  return `${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")}`
}

export function addDays(date: string, days: number): string {
  return toYmd(new Date(parseYmd(date).getTime() + days * DAY_MS))
}

export function daysBetween(from: string, to: string): number {
  return Math.round((parseYmd(to).getTime() - parseYmd(from).getTime()) / DAY_MS)
}

/** Real minutes between the start and end instants; an empty `endDate` means the same day. */
export function scheduleMinutes({ date, startTime, endDate, endTime }: Schedule): number {
  return daysBetween(date, endDate || date) * MAX_DEMAND_MINUTES + timeToMinutes(endTime) - timeToMinutes(startTime)
}

export function scheduleError(schedule: Schedule): { path: "endTime" | "endDate"; message: string } | null {
  const minutes = scheduleMinutes(schedule)
  if (minutes <= 0)
    return {
      path: "endTime",
      message: "O término deve ser depois do início (para terminar no dia seguinte, altere a data de término)",
    }
  if (minutes > MAX_DEMAND_MINUTES) return { path: "endDate", message: "A demanda pode durar no máximo 24 horas" }
  return null
}

/** Days between a stored demand's date and its end (0 or 1). */
export function endDayOffset(date: Date, endTime: Date | null): number {
  return endTime ? daysBetween(toYmd(date), toYmd(endTime)) : 0
}

export function storedHours(demand: { date: Date; startTime: Date | null; endTime: Date | null }): DemandHours | null {
  const startTime = toTimeValue(demand.startTime)
  const endTime = toTimeValue(demand.endTime)
  return startTime && endTime ? { startTime, endTime, dayOffset: endDayOffset(demand.date, demand.endTime) } : null
}

export function hoursOf({ date, startTime, endDate, endTime }: Schedule): DemandHours {
  return { startTime, endTime, dayOffset: daysBetween(date, endDate || date) }
}

/**
 * The demand(s) to save: two when it goes past midnight into another month (the first one ends at
 * 00:00), otherwise one. Ending exactly at midnight stays whole in the starting month.
 */
export function splitAtMonthEnd(schedule: Schedule): SchedulePart[] {
  const date = schedule.date.slice(0, 10)
  const endDate = (schedule.endDate || date).slice(0, 10)
  const { startTime, endTime } = schedule
  const whole = { date, startTime, endDate, endTime }
  const parts =
    endDate.slice(0, 7) !== date.slice(0, 7) && endTime !== "00:00"
      ? [
          { date, startTime, endDate, endTime: "00:00" },
          { date: endDate, startTime: "00:00", endDate, endTime },
        ]
      : [whole]
  return parts.map((part) => ({ ...part, minutes: scheduleMinutes(part) }))
}

/** The demand(s) of one occurrence starting on `date`. */
export function partsOn(date: string, { startTime, endTime, dayOffset }: DemandHours): SchedulePart[] {
  return splitAtMonthEnd({ date, startTime, endDate: addDays(date.slice(0, 10), dayOffset), endTime })
}

export type DayPart = { date: Date; startMinutes: number; minutes: number }

/**
 * A stored demand cut at midnight, one part per day — the rows of a timesheet (Planilhas Google).
 * One part when it has no times, ends the same day or ends exactly at 00:00; otherwise the first
 * part runs to 24:00 and the second from 00:00 to the end, so the parts add up to its duration.
 */
export function splitByDay(demand: {
  date: Date
  startTime: Date | null
  endTime: Date | null
  durationMinutes: number
}): DayPart[] {
  const startTime = toTimeValue(demand.startTime)
  const endTime = toTimeValue(demand.endTime)
  const startMinutes = startTime ? timeToMinutes(startTime) : 0
  const whole = [{ date: demand.date, startMinutes, minutes: demand.durationMinutes }]
  if (!startTime || !endTime || endTime === "00:00" || endDayOffset(demand.date, demand.endTime) < 1) return whole
  const firstDay = MAX_DEMAND_MINUTES - startMinutes
  return [
    { date: demand.date, startMinutes, minutes: firstDay },
    { date: parseYmd(addDays(toYmd(demand.date), 1)), startMinutes: 0, minutes: timeToMinutes(endTime) },
  ]
}
