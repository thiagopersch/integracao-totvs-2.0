import { describe, expect, it } from "vitest"
import { closedPeriods } from "./closing-periods"

describe("closedPeriods", () => {
  it("lists past months, crossing the year", () => {
    expect(closedPeriods(3, new Date(2027, 1, 10)).map((p) => p.period)).toEqual(["2027-01", "2026-12", "2026-11"])
  })
})
