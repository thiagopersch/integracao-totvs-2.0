/**
 * Dashboard with a year and month "Todos": the monthly figures of contracts and analysts are summed
 * over the year. Pure functions.
 */
import { currentMonth, monthForPeriod, round2, usageLevel, usagePercent, type UsageLevel } from "@/lib/contract-usage"
import { addBranchUsage, type BranchUsage, type ClientBranchUsage } from "@/lib/client-branch-split"
import type { Period } from "@/lib/period"

type Month = { year: number; month: number }

export const isWholeYear = (period: Period | null): boolean => !!period && !period.month

/**
 * Months the contract and analyst figures add up: the selected (or current) month, or every month of
 * the selected year. The running year stops at the current month, so allowances still to come don't
 * dilute the consumption.
 */
export function usageMonths(period: Period | null, now = new Date()): Month[] {
  if (!period || period.month) return [monthForPeriod(period, now)]
  const today = currentMonth(now)
  const last = period.year === today.year ? today.month : 12
  return Array.from({ length: last }, (_, i) => ({ year: period.year, month: i + 1 }))
}

type ClientUsageFigures = {
  clientId: string
  usedHours: number
  contractedHours: number
  baseHours: number
  extraHours: number
  percent: number
  level: UsageLevel
  closedScope: boolean
}

/**
 * One row per client from the months in order. A closed scope already accumulates since it started,
 * so its latest month is the figure; a monthly allowance is summed.
 */
export function mergeClientMonths<T extends ClientUsageFigures>(months: T[][]): T[] {
  const byClient = new Map<string, T>()
  for (const row of months.flat()) {
    const total = byClient.get(row.clientId)
    if (!total || row.closedScope) {
      byClient.set(row.clientId, { ...row })
      continue
    }
    const usedHours = round2(total.usedHours + row.usedHours)
    const contractedHours = round2(total.contractedHours + row.contractedHours)
    const percent = usagePercent(usedHours, contractedHours)
    byClient.set(row.clientId, {
      ...row,
      usedHours,
      contractedHours,
      baseHours: round2(total.baseHours + row.baseHours),
      extraHours: round2(total.extraHours + row.extraHours),
      percent,
      level: usageLevel(percent),
    })
  }
  return [...byClient.values()]
}

type Amounts = { hoursNormal: number; hoursExcess: number; valueNormal: number; valueExcess: number; valueTotal: number }

type AnalystFigures = {
  analystId: string
  analystName: string
  contracts: (Amounts & { contractId: string; branches: BranchUsage[] })[]
  totals: Amounts
}

const AMOUNT_KEYS = ["hoursNormal", "hoursExcess", "valueNormal", "valueExcess", "valueTotal"] as const

function addAmounts(target: Amounts, source: Amounts) {
  for (const key of AMOUNT_KEYS) target[key] = round2(target[key] + source[key])
}

/** Excess is a monthly rule, so each month is calculated on its own and then added per contract. */
export function mergeAnalystMonths<T extends AnalystFigures>(months: T[][]): T[] {
  const byAnalyst = new Map<string, T>()
  for (const row of months.flat()) {
    const total = byAnalyst.get(row.analystId)
    if (!total) {
      byAnalyst.set(row.analystId, structuredClone(row))
      continue
    }
    addAmounts(total.totals, row.totals)
    for (const contract of row.contracts) {
      const found = total.contracts.find((c) => c.contractId === contract.contractId)
      if (!found) {
        total.contracts.push(structuredClone(contract))
        continue
      }
      addAmounts(found, contract)
      const branches: ClientBranchUsage = { all: found.branches }
      for (const b of contract.branches) addBranchUsage(branches, "all", b.branchId, b.minutes, b.count)
    }
  }
  return [...byAnalyst.values()].sort((a, b) => a.analystName.localeCompare(b.analystName, "pt-BR"))
}
