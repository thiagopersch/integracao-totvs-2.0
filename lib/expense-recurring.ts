type Key = { category: string; description: string; clientId: string | null; projectId: string | null }

const key = (e: Key) => [e.category, e.description, e.clientId ?? "", e.projectId ?? ""].join("\u0000")

/** The recurring expenses of the previous month that the target month doesn't have yet. */
export function missingRecurring<T extends Key>(previous: T[], current: Key[]): T[] {
  const existing = new Set(current.map(key))
  return previous.filter((expense) => !existing.has(key(expense)))
}

/** "2027-01" → "2026-12". */
export function previousPeriod(period: string): string {
  const [year, month] = period.split("-").map(Number)
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`
}
