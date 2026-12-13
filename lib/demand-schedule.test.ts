import { describe, expect, it } from "vitest"
import { partsOn, scheduleError, scheduleMinutes, splitAtMonthEnd, splitByDay, storedHours } from "./demand-schedule"

const overnight = { date: "2026-12-04", startTime: "21:00", endDate: "2026-12-05", endTime: "02:00" }

describe("scheduleMinutes", () => {
  it("counts the exact hours across midnight", () => {
    expect(scheduleMinutes(overnight)).toBe(300)
  })

  it("treats an empty end date as the same day", () => {
    expect(scheduleMinutes({ date: "2026-12-04", startTime: "08:00", endTime: "09:30" })).toBe(90)
  })
})

describe("scheduleError", () => {
  it("accepts up to 24 hours", () => {
    expect(scheduleError(overnight)).toBeNull()
    expect(
      scheduleError({ date: "2026-12-04", startTime: "08:00", endDate: "2026-12-05", endTime: "08:00" })
    ).toBeNull()
  })

  it("rejects an end that is not after the start", () => {
    expect(scheduleError({ date: "2026-12-04", startTime: "21:00", endTime: "02:00" })?.path).toBe("endTime")
    expect(scheduleError({ ...overnight, endDate: "2026-12-03" })?.path).toBe("endTime")
  })

  it("rejects more than 24 hours", () => {
    expect(
      scheduleError({ date: "2026-12-04", startTime: "08:00", endDate: "2026-12-05", endTime: "08:01" })?.path
    ).toBe("endDate")
    expect(
      scheduleError({ date: "2026-12-04", startTime: "23:00", endDate: "2026-12-06", endTime: "00:00" })?.path
    ).toBe("endDate")
  })
})

describe("splitAtMonthEnd", () => {
  it("keeps one demand inside the month", () => {
    expect(splitAtMonthEnd(overnight)).toEqual([{ ...overnight, minutes: 300 }])
  })

  it("splits at the turn of the month, including the year", () => {
    expect(
      splitAtMonthEnd({ date: "2026-12-31", startTime: "21:00", endDate: "2027-01-01", endTime: "02:00" })
    ).toEqual([
      { date: "2026-12-31", startTime: "21:00", endDate: "2027-01-01", endTime: "00:00", minutes: 180 },
      { date: "2027-01-01", startTime: "00:00", endDate: "2027-01-01", endTime: "02:00", minutes: 120 },
    ])
  })

  it("does not split when it ends exactly at midnight", () => {
    expect(
      splitAtMonthEnd({ date: "2026-11-30", startTime: "21:00", endDate: "2026-12-01", endTime: "00:00" })
    ).toHaveLength(1)
  })

  it("splits only the occurrences of a repeat that cross the month", () => {
    const hours = { startTime: "22:00", endTime: "01:00", dayOffset: 1 }
    expect(partsOn("2026-02-27", hours).map((p) => p.minutes)).toEqual([180])
    expect(partsOn("2026-02-28", hours).map((p) => [p.date, p.minutes])).toEqual([
      ["2026-02-28", 120],
      ["2026-03-01", 60],
    ])
  })
})

describe("storedHours", () => {
  it("reads the day offset from the stored instants", () => {
    const demand = {
      date: new Date("2026-12-04T00:00:00Z"),
      startTime: new Date("2026-12-04T21:00:00Z"),
      endTime: new Date("2026-12-05T02:00:00Z"),
    }
    expect(storedHours(demand)).toEqual({ startTime: "21:00", endTime: "02:00", dayOffset: 1 })
  })

  it("is null for a demand without times", () => {
    expect(storedHours({ date: new Date("2026-12-04T00:00:00Z"), startTime: null, endTime: null })).toBeNull()
  })
})

describe("splitByDay", () => {
  const stored = (start: string, end: string | null, durationMinutes: number) => ({
    date: new Date(`${start.slice(0, 10)}T00:00:00Z`),
    startTime: new Date(`${start}Z`),
    endTime: end ? new Date(`${end}Z`) : null,
    durationMinutes,
  })
  const days = (parts: ReturnType<typeof splitByDay>) =>
    parts.map((p) => [p.date.toISOString().slice(0, 10), p.startMinutes, p.minutes])

  it("cuts a demand that goes past midnight into one part per day", () => {
    expect(days(splitByDay(stored("2026-12-12T20:00:00", "2026-12-13T00:30:00", 270)))).toEqual([
      ["2026-12-12", 1200, 240],
      ["2026-12-13", 0, 30],
    ])
  })

  it("keeps a full 24h demand's hours", () => {
    expect(days(splitByDay(stored("2026-12-12T08:00:00", "2026-12-13T08:00:00", 1440)))).toEqual([
      ["2026-12-12", 480, 960],
      ["2026-12-13", 0, 480],
    ])
  })

  it("keeps one part for the same day, an end at 00:00 or no times", () => {
    expect(days(splitByDay(stored("2026-12-12T08:00:00", "2026-12-12T09:30:00", 90)))).toEqual([["2026-12-12", 480, 90]])
    expect(days(splitByDay(stored("2026-12-12T20:00:00", "2026-12-13T00:00:00", 240)))).toEqual([["2026-12-12", 1200, 240]])
    expect(
      days(splitByDay({ date: new Date("2026-12-12T00:00:00Z"), startTime: null, endTime: null, durationMinutes: 60 }))
    ).toEqual([["2026-12-12", 0, 60]])
  })
})
