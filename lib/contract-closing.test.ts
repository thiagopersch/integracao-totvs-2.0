import { describe, expect, it } from "vitest"
import { closingTotal, excessHours } from "./contract-closing"

describe("contract closing", () => {
  it("counts only the hours beyond the available ones", () => {
    expect(excessHours(90 * 60, 100)).toBe(0)
    expect(excessHours(90, 1)).toBe(0.5)
  })
  it("adds the excess to the monthly value, and gives no total without its price", () => {
    expect(closingTotal({ monthlyValue: 1000, excessHours: 2.5, excessHourValue: 200 })).toBe(1500)
    expect(closingTotal({ monthlyValue: 1000, excessHours: 0, excessHourValue: null })).toBe(1000)
    expect(closingTotal({ monthlyValue: 1000, excessHours: 1, excessHourValue: null })).toBeNull()
  })
})
