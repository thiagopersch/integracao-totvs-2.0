import { describe, expect, it } from "vitest"
import { describeRecurrence, endOfMonth, expandRecurrence, MAX_OCCURRENCES, nthWeekdayOfMonth, recurrenceOptionLabel } from "./demand-recurrence"

describe("expandRecurrence", () => {
  it("DAILY covers every day, weekends included", () => {
    expect(expandRecurrence({ frequency: "DAILY", startDate: "2026-12-04", endDate: "2026-12-07" })).toEqual([
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
      "2026-12-07",
    ])
  })

  it("WEEKLY repeats on the start date's weekday", () => {
    expect(expandRecurrence({ frequency: "WEEKLY", startDate: "2026-12-04", endDate: "2026-12-25" })).toEqual([
      "2026-12-04",
      "2026-12-11",
      "2026-12-18",
      "2026-12-25",
    ])
  })

  it("WEEKDAYS skips Saturday and Sunday", () => {
    // 2026-12-04 is a Friday.
    expect(expandRecurrence({ frequency: "WEEKDAYS", startDate: "2026-12-04", endDate: "2026-12-08" })).toEqual([
      "2026-12-04",
      "2026-12-07",
      "2026-12-08",
    ])
  })

  it("CUSTOM uses the chosen weekdays", () => {
    expect(expandRecurrence({ frequency: "CUSTOM", weekdays: [1, 3], startDate: "2026-12-01", endDate: "2026-12-10" })).toEqual([
      "2026-12-02",
      "2026-12-07",
      "2026-12-09",
    ])
  })

  it("MONTHLY_NTH_WEEKDAY keeps the nth weekday of the month", () => {
    // 1st Friday of each month.
    expect(expandRecurrence({ frequency: "MONTHLY_NTH_WEEKDAY", startDate: "2026-12-04", endDate: "2027-03-31" })).toEqual([
      "2026-12-04",
      "2027-01-01",
      "2027-02-05",
      "2027-03-05",
    ])
  })

  it("MONTHLY_NTH_WEEKDAY on a 5th weekday means the last one", () => {
    // 2026-12-29 is the 5th (last) Tuesday.
    expect(nthWeekdayOfMonth("2026-12-29")).toBe(-1)
    expect(expandRecurrence({ frequency: "MONTHLY_NTH_WEEKDAY", startDate: "2026-12-29", endDate: "2027-02-28" })).toEqual([
      "2026-12-29",
      "2027-01-26",
      "2027-02-23",
    ])
  })

  it("YEARLY repeats the day and skips Feb 29 on non-leap years", () => {
    expect(expandRecurrence({ frequency: "YEARLY", startDate: "2028-02-29", endDate: "2032-12-31" })).toEqual(["2028-02-29", "2032-02-29"])
  })

  it("stops right after the limit", () => {
    const dates = expandRecurrence({ frequency: "DAILY", startDate: "2026-01-01", endDate: "2030-01-01" })
    expect(dates.length).toBe(MAX_OCCURRENCES + 1)
  })
})

describe("labels", () => {
  it("matches Google Calendar's options", () => {
    expect(recurrenceOptionLabel("WEEKLY", "2026-12-04")).toBe("Semanal: cada sexta-feira")
    expect(recurrenceOptionLabel("MONTHLY_NTH_WEEKDAY", "2026-12-04")).toBe("Mensal no(a) primeiro(a) sexta-feira")
    expect(recurrenceOptionLabel("YEARLY", "2026-12-04")).toBe("Anual em 4 de dezembro")
  })

  it("describes a saved series", () => {
    expect(describeRecurrence({ frequency: "DAILY", startDate: "2026-12-01", endDate: "2026-12-31" })).toBe("Todos os dias até 31/12/2026")
  })

  it("endOfMonth", () => {
    expect(endOfMonth("2026-12-04")).toBe("2026-12-31")
    expect(endOfMonth("2026-12-04", 2)).toBe("2027-02-28")
  })
})
