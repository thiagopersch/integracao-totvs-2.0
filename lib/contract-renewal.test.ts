import { describe, expect, it } from "vitest"
import { renewalPeriod } from "./contract-renewal"

describe("renewalPeriod", () => {
  it("keeps whole months", () => {
    expect(renewalPeriod("2026-01-01", "2026-12-31")).toEqual({ startDate: "2027-01-01", endDate: "2027-12-31" })
    expect(renewalPeriod("2026-03-15", "2026-09-14")).toEqual({ startDate: "2026-09-15", endDate: "2027-03-14" })
  })
  it("keeps the number of days otherwise", () => {
    expect(renewalPeriod("2026-01-10", "2026-01-30")).toEqual({ startDate: "2026-01-31", endDate: "2026-02-20" })
  })
})
