/** The closed months a client can answer, newest first; the current one is still running. */
export function closedPeriods(count: number, now = new Date()) {
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(Date.UTC(now.getFullYear(), now.getMonth() - 1 - i, 1))
    const year = date.getUTCFullYear()
    const month = date.getUTCMonth() + 1
    return { year, month, period: `${year}-${String(month).padStart(2, "0")}` }
  })
}
