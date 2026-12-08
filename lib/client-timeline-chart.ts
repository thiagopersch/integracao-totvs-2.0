import { appDayKey } from "@/lib/app-time"
import { shortMonthLabel } from "@/lib/finance"

/** One row per month ("YYYY-MM" keys), counting the events of each type in the app's time zone. */
export function countByMonth(
  events: { type: string; at: string }[],
  monthKeys: string[],
  types: readonly string[]
): Record<string, string | number>[] {
  const months = new Map(
    monthKeys.map((key) => [key, Object.fromEntries(types.map((t) => [t, 0])) as Record<string, number>])
  )
  for (const event of events) {
    const counts = months.get(appDayKey(new Date(event.at)).slice(0, 7))
    if (counts && event.type in counts) counts[event.type] += 1
  }
  return [...months].map(([key, counts]) => ({ month: shortMonthLabel(key), ...counts }))
}
