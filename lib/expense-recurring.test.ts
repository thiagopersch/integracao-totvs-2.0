import { describe, expect, it } from "vitest"
import { missingRecurring, previousPeriod } from "./expense-recurring"

const rent = { category: "Aluguel", description: "Sala", clientId: null, projectId: null }

describe("recurring expenses", () => {
  it("skips what the month already has", () => {
    const hosting = { ...rent, category: "Software", description: "Hospedagem" }
    expect(missingRecurring([rent, hosting], [rent])).toEqual([hosting])
    expect(missingRecurring([rent], [{ ...rent, clientId: "c1" }])).toEqual([rent])
  })
  it("goes back across the year", () => {
    expect(previousPeriod("2027-01")).toBe("2026-12")
    expect(previousPeriod("2026-10")).toBe("2026-09")
  })
})
