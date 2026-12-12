/**
 * pt-BR formatting without Intl (consistent on every Hermes/Android build). Dates are the API's
 * "YYYY-MM-DD" (UTC wall-clock, like the web) and are never shifted by the device time zone.
 */

export const MONTH_NAMES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
]
export const MONTH_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]
export const WEEKDAY_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"]
export const WEEKDAY_NAMES = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
]

export const pad2 = (n: number) => String(n).padStart(2, "0")

export function capitalize(text: string) {
  return text ? text[0].toUpperCase() + text.slice(1) : text
}

/** "YYYY-MM-DD" → [year, month (1-12), day]. */
export function splitYmd(ymd: string): [number, number, number] {
  const [y, m, d] = ymd.slice(0, 10).split("-").map(Number)
  return [y, m, d]
}

/** Today in the device's local calendar, as "YYYY-MM-DD". */
export function todayYmd(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`
}

export function ymdToLocalDate(ymd: string): Date {
  const [y, m, d] = splitYmd(ymd)
  return new Date(y, m - 1, d, 12, 0, 0)
}

export function localDateToYmd(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

export function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = splitYmd(ymd)
  const date = new Date(Date.UTC(y, m - 1, d + days))
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`
}

export function weekdayOf(ymd: string): number {
  const [y, m, d] = splitYmd(ymd)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

/** "12/12/2026" */
export function formatDate(ymd: string | null | undefined): string {
  if (!ymd) return "—"
  const [y, m, d] = splitYmd(ymd)
  return `${pad2(d)}/${pad2(m)}/${y}`
}

/** "sex, 12 dez" (year added when not the current one). */
export function formatDateShort(ymd: string, now: Date = new Date()): string {
  const [y, m, d] = splitYmd(ymd)
  const base = `${WEEKDAY_SHORT[weekdayOf(ymd)]}, ${d} ${MONTH_SHORT[m - 1]}`
  return y === now.getFullYear() ? base : `${base} ${y}`
}

/** "Hoje", "Ontem", "Amanhã" or "sexta-feira, 12 de dezembro de 2026". */
export function formatDateLong(ymd: string, now: Date = new Date()): string {
  const today = todayYmd(now)
  if (ymd === today) return "Hoje"
  if (ymd === addDaysYmd(today, -1)) return "Ontem"
  if (ymd === addDaysYmd(today, 1)) return "Amanhã"
  const [y, m, d] = splitYmd(ymd)
  return `${capitalize(WEEKDAY_NAMES[weekdayOf(ymd)])}, ${d} de ${MONTH_NAMES[m - 1]} de ${y}`
}

/** ISO timestamp → "12/12/2026 14:05" in the device's time zone. */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—"
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return "—"
  return `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

/** "agora", "há 5 min", "há 3 h", "há 2 dias", then the date. */
export function formatRelative(iso: string, now: Date = new Date()): string {
  const date = new Date(iso)
  const diff = Math.max(0, now.getTime() - date.getTime())
  const minutes = Math.floor(diff / 60000)
  if (minutes < 1) return "agora"
  if (minutes < 60) return `há ${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `há ${hours} h`
  const days = Math.floor(hours / 24)
  if (days < 7) return days === 1 ? "ontem" : `há ${days} dias`
  return formatDateTime(iso).slice(0, 10)
}

/** 90 → "1h30", 60 → "1h", 45 → "45min", 0 → "0h". */
export function formatMinutes(totalMinutes: number): string {
  const minutes = Math.max(0, Math.round(totalMinutes))
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return m === 0 ? "0h" : `${m}min`
  return m === 0 ? `${h}h` : `${h}h${pad2(m)}`
}

/** Decimal hours (1.5) → "1h30". */
export function formatHours(hours: number): string {
  return formatMinutes((Number.isFinite(hours) ? hours : 0) * 60)
}

/** 1234.5 → "1.234,5" (up to `decimals` places, trailing zeros dropped unless `fixed`). */
export function formatNumber(value: number, decimals = 1, fixed = false): string {
  const safe = Number.isFinite(value) ? value : 0
  const negative = safe < 0
  const [intPart, decPart = ""] = Math.abs(safe).toFixed(decimals).split(".")
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".")
  const decimalsText = fixed ? decPart : decPart.replace(/0+$/, "")
  return `${negative ? "-" : ""}${grouped}${decimalsText ? `,${decimalsText}` : ""}`
}

export function formatCurrency(value: number): string {
  return `R$ ${formatNumber(value, 2, true)}`
}

export function formatPercent(value: number): string {
  return `${formatNumber(value, 0)}%`
}

/** "1.234,56" / "1234.56" / "1234,5" → 1234.56; NaN when not a number. */
export function parseDecimal(text: string): number {
  const cleaned = text.replace(/[^\d.,-]/g, "").trim()
  if (!cleaned) return Number.NaN
  const lastComma = cleaned.lastIndexOf(",")
  const lastDot = cleaned.lastIndexOf(".")
  let normalized = cleaned
  if (lastComma > lastDot) normalized = cleaned.replace(/\./g, "").replace(",", ".")
  else if (lastDot > lastComma && lastComma !== -1) normalized = cleaned.replace(/,/g, "")
  return Number(normalized)
}

/** "2026-12" → "Dezembro de 2026". */
export function formatMonthKey(key: string): string {
  const [y, m] = key.split("-").map(Number)
  if (!y || !m) return key
  return `${capitalize(MONTH_NAMES[m - 1])} de ${y}`
}

export function monthKey(year: number, month: number) {
  return `${year}-${pad2(month)}`
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "?"
  return ((parts[0][0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase()
}
