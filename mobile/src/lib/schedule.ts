/**
 * Start/end of a demand — same rules as the web (lib/demand-schedule.ts): "HH:mm" times, the end may
 * fall on the next day, at most 24h. The server validates again; this gives instant feedback.
 */
import { addDaysYmd } from "./format.ts"

export const MAX_DEMAND_MINUTES = 24 * 60
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/

export function isTime(value: string): boolean {
  return TIME.test(value)
}

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number)
  return h * 60 + m
}

export function minutesToTime(total: number): string {
  const normalized = ((Math.round(total) % MAX_DEMAND_MINUTES) + MAX_DEMAND_MINUTES) % MAX_DEMAND_MINUTES
  return `${String(Math.floor(normalized / 60)).padStart(2, "0")}:${String(normalized % 60).padStart(2, "0")}`
}

/** Minutes between start and end; `nextDay` = the end is on the day after the start. */
export function scheduleMinutes(startTime: string, endTime: string, nextDay: boolean): number {
  if (!isTime(startTime) || !isTime(endTime)) return 0
  return (nextDay ? MAX_DEMAND_MINUTES : 0) + timeToMinutes(endTime) - timeToMinutes(startTime)
}

/** Message for the end field, or null when the schedule is valid. */
export function scheduleError(startTime: string, endTime: string, nextDay: boolean): string | null {
  if (!isTime(startTime)) return "Informe a hora de início"
  if (!isTime(endTime)) return "Informe a hora de término"
  const minutes = scheduleMinutes(startTime, endTime, nextDay)
  if (minutes <= 0)
    return nextDay
      ? "A demanda pode durar no máximo 24 horas"
      : "O término deve ser depois do início (ou marque “termina no dia seguinte”)"
  if (minutes > MAX_DEMAND_MINUTES) return "A demanda pode durar no máximo 24 horas"
  return null
}

/** The `endDate` the API expects: the next day, or undefined for the same day. */
export function endDateFor(date: string, nextDay: boolean): string | undefined {
  return nextDay ? addDaysYmd(date, 1) : undefined
}

/** The server saves a demand that runs into the next month as two (one per month), like the web. */
export function splitsAtMonthEnd(date: string, nextDay: boolean, endTime: string): boolean {
  if (!nextDay || endTime === "00:00") return false
  return addDaysYmd(date, 1).slice(0, 7) !== date.slice(0, 7)
}

/** Default end one hour after the start (wrapping past midnight). */
export function defaultEnd(startTime: string): string {
  return isTime(startTime) ? minutesToTime(timeToMinutes(startTime) + 60) : "10:00"
}

/** Current time rounded down to the quarter hour: "14:07" → "14:00". */
export function roundedNow(now: Date = new Date()): string {
  return minutesToTime(Math.floor((now.getHours() * 60 + now.getMinutes()) / 15) * 15)
}

/** New start keeping the duration: the end (and "next day") move with it. Invalid duration → only the start changes. */
export function shiftStart(
  startTime: string,
  endTime: string,
  nextDay: boolean,
  newStart: string
): { startTime: string; endTime: string; nextDay: boolean } {
  const duration = scheduleMinutes(startTime, endTime, nextDay)
  if (!isTime(newStart) || duration <= 0 || duration > MAX_DEMAND_MINUTES)
    return { startTime: newStart, endTime, nextDay }
  const end = timeToMinutes(newStart) + duration
  return { startTime: newStart, endTime: minutesToTime(end), nextDay: end >= MAX_DEMAND_MINUTES }
}
