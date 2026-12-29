import { describe, expect, it } from "vitest"
import { mergeAnalystMonths, mergeClientMonths, usageMonths } from "./dashboard-year-usage"

const now = new Date(Date.UTC(2026, 2, 15))

const client = (over: Partial<Parameters<typeof mergeClientMonths>[0][number][number]>) => ({
  clientId: "c1",
  usedHours: 10,
  contractedHours: 20,
  baseHours: 20,
  extraHours: 0,
  percent: 50,
  level: "ok" as const,
  closedScope: false,
  ...over,
})

describe("usageMonths", () => {
  it("uses the selected month", () => {
    expect(usageMonths({ year: 2025, month: 4 }, now)).toEqual([{ year: 2025, month: 4 }])
  })
  it("uses the current month without a period", () => {
    expect(usageMonths(null, now)).toEqual([{ year: 2026, month: 3 }])
  })
  it("covers the whole past year", () => {
    expect(usageMonths({ year: 2025 }, now)).toHaveLength(12)
  })
  it("stops the running year at the current month", () => {
    expect(usageMonths({ year: 2026 }, now).map((m) => m.month)).toEqual([1, 2, 3])
  })
})

describe("mergeClientMonths", () => {
  it("adds the monthly allowances and hours", () => {
    const [row] = mergeClientMonths([[client({})], [client({ usedHours: 30, extraHours: 10, contractedHours: 30 })]])
    expect(row).toMatchObject({ usedHours: 40, contractedHours: 50, baseHours: 40, extraHours: 10, percent: 80, level: "warning" })
  })
  it("keeps the latest figure of a closed scope, which already accumulates", () => {
    const [row] = mergeClientMonths([[client({ closedScope: true })], [client({ closedScope: true, usedHours: 18, percent: 90 })]])
    expect(row).toMatchObject({ usedHours: 18, contractedHours: 20, percent: 90 })
  })
})

describe("mergeAnalystMonths", () => {
  const month = (hours: number, branchMinutes: number) => [
    {
      analystId: "a1",
      analystName: "Ana",
      contracts: [
        {
          contractId: "k1",
          branches: [{ branchId: "b1", minutes: branchMinutes, count: 1 }],
          hoursNormal: hours,
          hoursExcess: 1,
          valueNormal: hours * 100,
          valueExcess: 150,
          valueTotal: hours * 100 + 150,
        },
      ],
      totals: { hoursNormal: hours, hoursExcess: 1, valueNormal: hours * 100, valueExcess: 150, valueTotal: hours * 100 + 150 },
    },
  ]
  it("adds hours, values and branches per contract", () => {
    const [row] = mergeAnalystMonths([month(2, 120), month(3, 60)])
    expect(row.totals).toEqual({ hoursNormal: 5, hoursExcess: 2, valueNormal: 500, valueExcess: 300, valueTotal: 800 })
    expect(row.contracts).toHaveLength(1)
    expect(row.contracts[0]).toMatchObject({ hoursNormal: 5, branches: [{ branchId: "b1", minutes: 180, count: 2 }] })
  })
})
