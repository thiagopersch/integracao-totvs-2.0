/**
 * "Repetir demanda" (Google Calendar-like): the repeat rules and how a rule expands into dates.
 * Dates are "YYYY-MM-DD" strings handled in UTC — the same way `Demand.date` is stored.
 */

export const RECURRENCE_FREQUENCIES = ["DAILY", "WEEKLY", "MONTHLY_NTH_WEEKDAY", "YEARLY", "WEEKDAYS", "CUSTOM"] as const
export type RecurrenceFrequency = (typeof RECURRENCE_FREQUENCIES)[number]

/** Most demands one repeat can generate (a year of daily demands). */
export const MAX_OCCURRENCES = 366

export const WEEKDAY_NAMES = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"]
export const WEEKDAY_SHORT = ["D", "S", "T", "Q", "Q", "S", "S"]
const MONTH_NAMES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"]
const ORDINALS = ["primeiro(a)", "segundo(a)", "terceiro(a)", "quarto(a)"]

export type RecurrenceRule = {
  frequency: RecurrenceFrequency
  /** CUSTOM only: 0 = Sunday … 6 = Saturday. */
  weekdays?: number[]
  startDate: string
  endDate: string
}

const DAY_MS = 86_400_000

export function parseYmd(value: string): Date {
  const [y, m, d] = value.slice(0, 10).split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

export function toYmd(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/** Last day of the month of `value`, `addMonths` months ahead ("Fim deste mês", "Fim do próximo mês"). */
export function endOfMonth(value: string, addMonths = 0): string {
  const date = parseYmd(value)
  return toYmd(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + addMonths + 1, 0)))
}

export function endOfYear(value: string): string {
  return `${value.slice(0, 4)}-12-31`
}

function isLastWeekdayOfMonth(date: Date): boolean {
  return new Date(date.getTime() + 7 * DAY_MS).getUTCMonth() !== date.getUTCMonth()
}

/** Which weekday of the month the date is: 1..4, or -1 for the 5th ("último(a)"). */
export function nthWeekdayOfMonth(value: string): number {
  const nth = Math.ceil(parseYmd(value).getUTCDate() / 7)
  return nth >= 5 ? -1 : nth
}

/** Option labels as Google Calendar shows them for the chosen date. */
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
      return "Personalizar..."
  }
}

/** Short description of a saved series: "Todos os dias até 31/12/2026". */
export function describeRecurrence(rule: { frequency: RecurrenceFrequency; weekdays?: number[]; startDate: string; endDate: string }): string {
  const until = parseYmd(rule.endDate).toLocaleDateString("pt-BR", { timeZone: "UTC" })
  const base =
    rule.frequency === "CUSTOM"
      ? `Semanal: ${[...(rule.weekdays ?? [])].sort().map((d) => WEEKDAY_NAMES[d]).join(", ")}`
      : recurrenceOptionLabel(rule.frequency, rule.startDate)
  return `${base} até ${until}`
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
      // 29/02 only repeats on leap years.
      return date.getUTCMonth() === start.getUTCMonth() && date.getUTCDate() === start.getUTCDate()
  }
}

/**
 * Every date of the rule inside [startDate, endDate]. Stops after `MAX_OCCURRENCES + 1` dates, so
 * callers can tell "too many" (`length > MAX_OCCURRENCES`) without walking a huge range.
 */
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
