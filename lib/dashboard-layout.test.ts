import { describe, expect, it } from "vitest"
import { orderedIds, previousPeriod, trend } from "@/lib/dashboard-layout"

describe("dashboard layout", () => {
  it("keeps the saved order and appends new blocks", () => {
    expect(orderedIds(["a", "b", "c"], { order: ["b", "gone", "a"], hidden: [] })).toEqual(["b", "a", "c"])
    expect(orderedIds(["a", "b"])).toEqual(["a", "b"])
  })

  it("steps back one month or one year", () => {
    expect(previousPeriod({ year: 2026, month: 1 })).toEqual({ year: 2025, month: 12 })
    expect(previousPeriod({ year: 2026 })).toEqual({ year: 2025 })
  })

  it("has no trend without a previous value", () => {
    expect(trend(5, 0)).toBeNull()
    expect(trend(112, 100)).toBe("▲ 12%")
    expect(trend(50, 100)).toBe("▼ 50%")
  })
})
