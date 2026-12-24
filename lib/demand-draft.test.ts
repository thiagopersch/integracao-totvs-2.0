import { describe, expect, it } from "vitest"
import { intervalDraft } from "./demand-draft"

describe("intervalDraft", () => {
  it("keeps the local day and time of both ends, across midnight too", () => {
    expect(intervalDraft(new Date(2026, 11, 24, 23, 5), new Date(2026, 11, 25, 0, 40))).toEqual({
      date: "2026-12-24", startTime: "23:05", endDate: "2026-12-25", endTime: "00:40",
    })
  })
  it("counts at least one minute", () => {
    expect(intervalDraft(new Date(2026, 0, 1, 10, 0, 0), new Date(2026, 0, 1, 10, 0, 20)).endTime).toBe("10:01")
  })
})
