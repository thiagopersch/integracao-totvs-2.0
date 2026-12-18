import { describe, expect, it } from "vitest"
import { formatBirthDate, formatMinutes, formatMoment } from "./format"

describe("rubeus-crm format", () => {
  it("formats an ISO date as dd/mm/yyyy without touching the time zone", () => {
    expect(formatBirthDate("1982-01-01")).toBe("01/01/1982")
    expect(formatBirthDate("2000-12-31T23:59:59-03:00")).toBe("31/12/2000")
    expect(formatBirthDate(null)).toBeNull()
    expect(formatBirthDate("sem data")).toBe("sem data")
  })
  it("formats a moment as dd/mm/yyyy hh:mm", () => {
    expect(formatMoment("2026-12-18 14:11:46")).toBe("18/12/2026 14:11")
    expect(formatMoment("2026-12-18")).toBe("18/12/2026")
  })
  it("formats minutes", () => {
    expect(formatMinutes(37)).toBe("37min")
    expect(formatMinutes(132)).toBe("2h 12min")
    expect(formatMinutes(1500)).toBe("1d 1h")
    expect(formatMinutes(null)).toBeNull()
  })
})
