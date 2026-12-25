import { describe, expect, it } from "vitest"
import { toClientChart } from "@/lib/dashboard-client-chart"

describe("toClientChart", () => {
  it("adds one zero-filled column per client", () => {
    const days = [{ day: "2026-12-01", ok: 2, fail: 1 }, { day: "2026-12-02", ok: 0, fail: 0 }]
    expect(toClientChart(days, [{ day: "2026-12-01", clientId: "a", total: 3 }], ["a"])).toEqual([
      { date: "2026-12-01", calls: 3, a: 3 },
      { date: "2026-12-02", calls: 0, a: 0 },
    ])
  })
})
