/** "2026-12" → [first day, first day of the next month) in UTC; anything else means the given date's month. */
export function monthRange(month: string | undefined, now = new Date()) {
  const value = month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : now.toISOString().slice(0, 7)
  const [year, number] = value.split("-").map(Number) as [number, number]
  return { month: value, from: new Date(Date.UTC(year, number - 1, 1)), to: new Date(Date.UTC(year, number, 1)) }
}

/** Percentage of the goal already delivered; null without a goal. */
export function occupancy(minutes: number, goalHours: number | null | undefined): number | null {
  return goalHours && goalHours > 0 ? Math.round((minutes / (goalHours * 60)) * 100) : null
}
