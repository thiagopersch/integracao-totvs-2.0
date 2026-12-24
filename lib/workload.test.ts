import { describe, expect, it } from "vitest"
import { monthRange, occupancy } from "./workload"

describe("workload", () => {
  it("bounds the month, falling back to the current one", () => {
    expect(monthRange("2026-12").to.toISOString()).toBe("2027-01-01T00:00:00.000Z")
    expect(monthRange("x", new Date("2026-03-15T12:00:00Z")).month).toBe("2026-03")
  })

  it("has no occupancy without a goal", () => {
    expect(occupancy(600, null)).toBeNull()
    expect(occupancy(600, 20)).toBe(50)
  })
})
