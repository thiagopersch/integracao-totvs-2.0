import { describe, expect, it } from "vitest"
import { appDayKey, appDaysRange, appDayKeys, fillDays, lastAppDays, toInstantRange } from "./app-time"

const november = toInstantRange({ gte: new Date("2026-11-01T00:00:00Z"), lt: new Date("2026-12-01T00:00:00Z") })
const now = new Date("2026-12-03T15:00:00Z")

describe("app-time", () => {
  it("starts and ends a month at São Paulo midnight", () => {
    expect(november.gte.toISOString()).toBe("2026-11-01T03:00:00.000Z")
    expect(november.lt.toISOString()).toBe("2026-12-01T03:00:00.000Z")
  })

  it("keeps a late-night call on the local day", () => {
    expect(appDayKey(new Date("2026-11-10T01:30:00Z"))).toBe("2026-11-09")
  })

  it("lists every day of the range, stopping at today", () => {
    expect(appDayKeys(november, now)).toHaveLength(30)
    const december = toInstantRange({ gte: new Date("2026-12-01T00:00:00Z"), lt: new Date("2027-01-01T00:00:00Z") })
    expect(appDayKeys(december, now)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"])
  })

  it("counts today among the last days", () => {
    expect(appDayKeys(lastAppDays(7, now), now)).toEqual([
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
    ])
  })

  it("fills days without records and keeps an empty result empty", () => {
    const rows = fillDays([{ key: "2026-11-02", ok: 3 }], november, { ok: 0 }, now)
    expect(rows).toHaveLength(30)
    expect(rows.slice(0, 3)).toEqual([
      { day: "01/11", ok: 0 },
      { day: "02/11", ok: 3 },
      { day: "03/11", ok: 0 },
    ])
    expect(fillDays([], november, { ok: 0 }, now)).toEqual([])
  })
})

describe("appDaysRange", () => {
  it("covers both days in full, in the app's zone", () => {
    const range = appDaysRange("2026-03-31", "2026-04-01")
    expect(appDayKey(range.gte)).toBe("2026-03-31")
    expect(appDayKey(new Date(range.gte.getTime() - 1))).toBe("2026-03-30")
    expect(appDayKey(new Date(range.lt.getTime() - 1))).toBe("2026-04-01")
    expect(appDayKey(range.lt)).toBe("2026-04-02")
  })
})
