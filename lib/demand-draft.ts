/**
 * A demand being started from somewhere else (stopwatch, calendar event): the values go through
 * sessionStorage, not the URL, so titles never end up in addresses or server logs.
 */
export type DemandDraft = {
  name?: string
  description?: string
  clientId?: string
  /** `yyyy-MM-dd` and `HH:mm`, in the user's time. */
  date?: string
  startTime?: string
  endDate?: string
  endTime?: string
}

const KEY = "demand-draft"

const pad = (value: number) => String(value).padStart(2, "0")
const day = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const time = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

/** Form values of an interval; at least one minute, so a quick stop still saves. */
export function intervalDraft(start: Date, end: Date): Pick<DemandDraft, "date" | "startTime" | "endDate" | "endTime"> {
  const last = new Date(Math.max(end.getTime(), start.getTime() + 60_000))
  return { date: day(start), startTime: time(start), endDate: day(last), endTime: time(last) }
}

export function saveDemandDraft(draft: DemandDraft) {
  sessionStorage.setItem(KEY, JSON.stringify(draft))
}

export function takeDemandDraft(): DemandDraft | null {
  const raw = sessionStorage.getItem(KEY)
  sessionStorage.removeItem(KEY)
  try {
    return raw ? (JSON.parse(raw) as DemandDraft) : null
  } catch {
    return null
  }
}
