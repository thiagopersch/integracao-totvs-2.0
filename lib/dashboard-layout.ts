import { periodToDateRange, type Period } from "@/lib/period"

export type DashboardLayoutPreference = { order: string[]; hidden: string[] }

/** The user's order first; blocks added after they saved it keep their default place at the end. */
export function orderedIds(ids: string[], preference?: DashboardLayoutPreference): string[] {
  const chosen = (preference?.order ?? []).filter((id) => ids.includes(id))
  return [...chosen, ...ids.filter((id) => !chosen.includes(id))]
}

/** The month before a month, or the year before a year. */
export function previousPeriod(period: Period): Period {
  if (!period.month) return { year: period.year - 1 }
  return period.month === 1 ? { year: period.year - 1, month: 12 } : { year: period.year, month: period.month - 1 }
}

export const previousDateRange = (period: Period) => periodToDateRange(previousPeriod(period))!

/** "▲ 12%" against the previous value; null when there is nothing to compare with. */
export function trend(current: number, previous: number): string | null {
  if (!previous) return null
  const change = Math.round(((current - previous) / previous) * 100)
  return change === 0 ? "= igual" : `${change > 0 ? "▲" : "▼"} ${Math.abs(change)}%`
}
