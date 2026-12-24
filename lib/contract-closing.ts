import { round2 } from "@/lib/contract-usage"

export type ClosingDemand = { date: string; name: string; analysts: string; minutes: number; status: string }

export type ClosingRow = {
  clientId: string
  clientName: string
  closedScope: boolean
  availableHours: number
  usedHours: number
  excessHours: number
  monthlyValue: number
  /** Price of one excess hour; null = not registered on the contract. */
  excessHourValue: number | null
  demands: ClosingDemand[]
}

/** Hours of the month beyond what could be spent in it. */
export function excessHours(usedMinutes: number, availableHours: number): number {
  return Math.max(0, round2(usedMinutes / 60 - availableHours))
}

/** Null when there are excess hours and no price for them: the total would be understated. */
export function closingTotal(row: Pick<ClosingRow, "monthlyValue" | "excessHours" | "excessHourValue">): number | null {
  if (row.excessHours > 0 && row.excessHourValue == null) return null
  return round2(row.monthlyValue + row.excessHours * (row.excessHourValue ?? 0))
}
