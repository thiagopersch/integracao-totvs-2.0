/**
 * One row per day with the total (`calls`) and one column per client, so the chart can stack them.
 */
export function toClientChart(
  days: { day: string; ok: number; fail: number }[],
  byClient: { day: string; clientId: string; total: number }[],
  clientIds: string[]
): { date: string; calls: number; [clientId: string]: string | number }[] {
  const totals = new Map(byClient.map((row) => [`${row.day}|${row.clientId}`, row.total]))
  return days.map((day) => ({
    ...Object.fromEntries(clientIds.map((id) => [id, totals.get(`${day.day}|${id}`) ?? 0])),
    date: day.day,
    calls: day.ok + day.fail,
  }))
}
