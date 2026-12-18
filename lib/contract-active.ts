import { appDayKey } from "@/lib/app-time"

/** Today as a date-only value (UTC midnight of the app's calendar day), the way start/end dates are stored. */
export function appToday(now: Date = new Date()): Date {
  return new Date(`${appDayKey(now)}T00:00:00.000Z`)
}

/**
 * Contracts the dashboards and KPIs count: status ACTIVE and in force today (already started,
 * not past its end date). The listing inside a client still shows every contract.
 */
export function activeContractWhere(now: Date = new Date()) {
  const today = appToday(now)
  return {
    status: "ACTIVE" as const,
    startDate: { lte: today },
    OR: [{ endDate: null }, { endDate: { gte: today } }],
  }
}

/**
 * Contracts that are not expired by date: no end date or ending today or later. Used by the general
 * contract listing, which hides what has already ended (the client's own listing keeps it).
 */
export function notExpiredContractWhere(now: Date = new Date()) {
  return { OR: [{ endDate: null }, { endDate: { gte: appToday(now) } }] }
}
