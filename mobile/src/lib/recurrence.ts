/**
 * "Repetir demanda" — a port of the web's lib/demand-recurrence.ts (labels and expansion). The
 * server expands the series again; here it labels the options and counts the occurrences so the
 * form warns before the 366 limit.
 */
import { MONTH_NAMES, WEEKDAY_NAMES, formatDate } from "./format.ts"

export const RECURRENCE_FREQUENCIES = [
  "DAILY",
  "WEEKLY",
  "MONTHLY_NTH_WEEKDAY",
  "YEARLY",
  "WEEKDAYS",
  "CUSTOM",
] as const
export type RecurrenceFrequency = (typeof RECURRENCE_FREQUENCIES)[number]
export const MAX_OCCURRENCES = 366
export const WEEKDAY_LETTERS = ["D", "S", "T", "Q", "Q", "S", "S"]

const ORDINALS = ["primeiro(a)", "segundo(a)", "terceiro(a)", "quarto(a)"]
const DAY_MS = 86_400_000

export type RecurrenceRule = { frequency: RecurrenceFrequency; weekdays?: number[]; startDate: string; endDate: string }

function parseYmd(value: string): Date {
  const [y, m, d] = value.slice(0, 10).split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
function toYmd(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function endOfMonth(value: string, addMonths = 0): string {
  const date = parseYmd(value)
  return toYmd(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + addMonths + 1, 0)))
}

/** 1..4, or -1 for the 5th weekday of the month ("último(a)"). */
export function nthWeekdayOfMonth(value: string): number {
  const nth = Math.ceil(parseYmd(value).getUTCDate() / 7)
  return nth >= 5 ? -1 : nth
}

function isLastWeekdayOfMonth(date: Date): boolean {
  return new Date(date.getTime() + 7 * DAY_MS).getUTCMonth() !== date.getUTCMonth()
}

export function recurrenceOptionLabel(frequency: RecurrenceFrequency, value: string): string {
  const date = value ? parseYmd(value) : null
  const weekday = date ? WEEKDAY_NAMES[date.getUTCDay()] : "dia da semana"
  switch (frequency) {
    case "DAILY":
      return "Todos os dias"
    case "WEEKLY":
      return `Semanal: cada ${weekday}`
    case "MONTHLY_NTH_WEEKDAY": {
      const nth = date ? nthWeekdayOfMonth(value) : 1
      return `Mensal no(a) ${nth === -1 ? "último(a)" : ORDINALS[nth - 1]} ${weekday}`
    }
    case "YEARLY":
      return date ? `Anual em ${date.getUTCDate()} de ${MONTH_NAMES[date.getUTCMonth()]}` : "Anual"
    case "WEEKDAYS":
      return "Todos os dias da semana (segunda a sexta-feira)"
    case "CUSTOM":
      return "Personalizar dias da semana"
  }
}

export function describeRecurrence(rule: {
  frequency: string
  weekdays?: number[]
  startDate: string
  endDate: string
}): string {
  const base =
    rule.frequency === "CUSTOM"
      ? `Semanal: ${[...(rule.weekdays ?? [])]
          .sort()
          .map((d) => WEEKDAY_NAMES[d])
          .join(", ")}`
      : (RECURRENCE_FREQUENCIES as readonly string[]).includes(rule.frequency)
        ? recurrenceOptionLabel(rule.frequency as RecurrenceFrequency, rule.startDate)
        : rule.frequency
  return `${base} até ${formatDate(rule.endDate)}`
}

function matches(rule: RecurrenceRule, start: Date, date: Date): boolean {
  const dow = date.getUTCDay()
  switch (rule.frequency) {
    case "DAILY":
      return true
    case "WEEKLY":
      return dow === start.getUTCDay()
    case "WEEKDAYS":
      return dow >= 1 && dow <= 5
    case "CUSTOM":
      return (rule.weekdays ?? []).includes(dow)
    case "MONTHLY_NTH_WEEKDAY": {
      if (dow !== start.getUTCDay()) return false
      const nth = nthWeekdayOfMonth(toYmd(start))
      return nth === -1 ? isLastWeekdayOfMonth(date) : Math.ceil(date.getUTCDate() / 7) === nth
    }
    case "YEARLY":
      return date.getUTCMonth() === start.getUTCMonth() && date.getUTCDate() === start.getUTCDate()
  }
}

/** Dates of the rule in [startDate, endDate]; stops at MAX_OCCURRENCES + 1 so "too many" is detectable. */
export function expandRecurrence(rule: RecurrenceRule): string[] {
  if (!rule.startDate || !rule.endDate) return []
  const start = parseYmd(rule.startDate)
  const end = parseYmd(rule.endDate)
  const dates: string[] = []
  for (let t = start.getTime(); t <= end.getTime(); t += DAY_MS) {
    const date = new Date(t)
    if (matches(rule, start, date)) {
      dates.push(toYmd(date))
      if (dates.length > MAX_OCCURRENCES) break
    }
  }
  return dates
}

export function endOfYear(value: string): string {
  return `${value.slice(0, 4)}-12-31`
}

/** State of the form's "Repetir demanda" block (web: components/demands/demand-recurrence-fields.tsx). */
export type RecurrenceState = { enabled: boolean; frequency: RecurrenceFrequency; weekdays: number[]; endDate: string }

/** End of the date's month — or of the next one when the date is already the month's last day. */
export function defaultEndDate(date: string): string {
  const end = endOfMonth(date)
  return end === date.slice(0, 10) ? endOfMonth(date, 1) : end
}

export function initialRecurrenceState(
  date: string,
  saved?: { frequency: string; weekdays: number[]; endDate: string } | null
): RecurrenceState {
  if (saved) {
    return {
      enabled: true,
      frequency: saved.frequency as RecurrenceFrequency,
      weekdays: saved.weekdays,
      endDate: saved.endDate.slice(0, 10),
    }
  }
  return {
    enabled: false,
    frequency: "WEEKDAYS",
    weekdays: date ? [parseYmd(date).getUTCDay()] : [1],
    endDate: date ? defaultEndDate(date) : "",
  }
}

export function recurrenceDates(state: RecurrenceState, date: string): string[] {
  if (!state.enabled || !date || !state.endDate) return []
  return expandRecurrence({
    frequency: state.frequency,
    weekdays: state.weekdays,
    startDate: date,
    endDate: state.endDate,
  })
}

export function recurrenceError(state: RecurrenceState, date: string): string | null {
  if (!state.enabled) return null
  if (!state.endDate) return "Informe até quando repetir"
  if (state.endDate < date) return "A data final deve ser igual ou depois da data da demanda"
  if (state.frequency === "CUSTOM" && state.weekdays.length === 0) return "Selecione ao menos um dia da semana"
  const count = recurrenceDates(state, date).length
  if (count === 0) return "Nenhuma data no período escolhido"
  if (count > MAX_OCCURRENCES) return `Máximo de ${MAX_OCCURRENCES} repetições — reduza o período`
  return null
}
