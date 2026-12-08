import { describe, expect, it } from "vitest"
import { countByMonth } from "./client-timeline-chart"

describe("countByMonth", () => {
  it("counts each type in the month of the app's time zone", () => {
    const rows = countByMonth(
      [
        // 02:00 UTC on 1 December is still 30 November in Brazil.
        { type: "note", at: "2026-12-01T02:00:00.000Z" },
        { type: "note", at: "2026-12-01T12:00:00.000Z" },
        { type: "backup", at: "2026-11-10T12:00:00.000Z" },
      ],
      ["2026-11", "2026-12"],
      ["note", "backup"]
    )
    expect(rows).toEqual([
      { month: "11/26", note: 1, backup: 1 },
      { month: "12/26", note: 1, backup: 0 },
    ])
  })

  it("leaves out what is outside the months or the types asked", () => {
    const rows = countByMonth(
      [
        { type: "note", at: "2027-03-01T12:00:00.000Z" },
        { type: "audit", at: "2026-12-02T12:00:00.000Z" },
      ],
      ["2026-12"],
      ["note"]
    )
    expect(rows).toEqual([{ month: "12/26", note: 0 }])
  })
})
