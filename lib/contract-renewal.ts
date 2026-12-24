/** `yyyy-MM-dd` dates are calendar days: all the math is in UTC. */
const parse = (day: string) => {
  const [y, m, d] = day.slice(0, 10).split("-").map(Number)
  return { y, m, d }
}
const format = (date: Date) => date.toISOString().slice(0, 10)

/** The next term: starts the day after the old one ends and lasts as many months. */
export function renewalPeriod(startDate: string, endDate: string): { startDate: string; endDate: string } {
  const old = parse(startDate)
  const end = parse(endDate)
  const next = new Date(Date.UTC(end.y, end.m - 1, end.d + 1))
  const afterEnd = { y: next.getUTCFullYear(), m: next.getUTCMonth() + 1, d: next.getUTCDate() }
  const months = (afterEnd.y - old.y) * 12 + (afterEnd.m - old.m)
  // Whole months keep the calendar shape (01/01 to 31/12); anything else keeps the number of days.
  if (months > 0 && afterEnd.d === old.d) {
    return { startDate: format(next), endDate: format(new Date(Date.UTC(afterEnd.y, afterEnd.m - 1 + months, afterEnd.d - 1))) }
  }
  const length = Date.UTC(end.y, end.m - 1, end.d) - Date.UTC(old.y, old.m - 1, old.d)
  return { startDate: format(next), endDate: format(new Date(next.getTime() + length)) }
}
