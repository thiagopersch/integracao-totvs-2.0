/** Date helpers for CRM values. Pure string work: no `Date`, so a birth date never shifts with the time zone. */

const DATE = /^(\d{4})-(\d{2})-(\d{2})/

/** "1982-01-01" → "01/01/1982". Anything that is not an ISO date comes back unchanged. */
export function formatBirthDate(value: string | null | undefined): string | null {
  if (!value) return null
  const m = DATE.exec(value)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : value
}

/** "2026-12-18 14:11:46" → "18/12/2026 14:11". */
export function formatMoment(value: string | null | undefined): string | null {
  if (!value) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(value)
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : formatBirthDate(value)
}

/** 37 → "37min", 132 → "2h 12min", 1500 → "1d 1h". */
export function formatMinutes(minutes: number | null | undefined): string | null {
  if (minutes == null || !Number.isFinite(minutes)) return null
  if (minutes < 60) return `${minutes}min`
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ${minutes % 60}min`
  return `${Math.floor(minutes / 1440)}d ${Math.floor((minutes % 1440) / 60)}h`
}
