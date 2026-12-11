import { describe, expect, it } from "vitest"
import type { AgendaEvent } from "@/lib/agenda/events"
import {
  eventDays,
  placeDay,
  shiftAnchor,
  viewDays,
  clickRange,
  draftSegment,
  dragRange,
  isPast,
  moveRange,
} from "@/lib/agenda/layout"

const event = (id: string, start: string, end: string, allDay = false) => ({ id, start, end, allDay }) as AgendaEvent
const at = (time: string) => `2026-03-02T${time}:00-03:00`

describe("agenda layout", () => {
  it("lists the days of each view", () => {
    expect(viewDays("3", "2026-03-04")).toEqual(["2026-03-04", "2026-03-05", "2026-03-06"])
    expect(viewDays("week", "2026-03-04")[0]).toBe("2026-03-01")
    const month = viewDays("month", "2026-03-18")
    expect(month).toHaveLength(42)
    expect(month[0]).toBe("2026-03-01")
    expect(shiftAnchor("month", "2026-01-31", 1)).toBe("2026-02-01")
    expect(shiftAnchor("4", "2026-03-04", -1)).toBe("2026-02-28")
  })

  it("does not carry an event ending at midnight into the next day", () => {
    expect(eventDays(event("a", at("23:00"), "2026-03-03T00:00:00-03:00"))).toEqual({
      first: "2026-03-02",
      last: "2026-03-02",
    })
  })

  it("puts overlapping events side by side and reuses freed columns", () => {
    const placed = placeDay(
      [
        event("a", at("09:00"), at("11:00")),
        event("b", at("09:30"), at("10:00")),
        event("c", at("10:00"), at("10:30")),
        event("d", at("14:00"), at("15:00")),
      ],
      "2026-03-02"
    )
    expect(placed.map((p) => [p.event.id, p.column, p.columns])).toEqual([
      ["a", 0, 2],
      ["b", 1, 2],
      ["c", 1, 2],
      ["d", 0, 1],
    ])
  })
})

describe("drag selection", () => {
  const day = "2026-12-12"

  it("selects both ends, snapped to 15 minutes, in either direction", () => {
    const expected = { allDay: false, start: `${day}T08:00`, end: `${day}T12:45` }
    expect(dragRange({ day, minutes: 487 }, { day, minutes: 751 })).toEqual(expected)
    expect(dragRange({ day, minutes: 751 }, { day, minutes: 487 })).toEqual(expected)
  })

  it("runs continuously from one day to another", () => {
    const range = dragRange({ day: "2026-12-13", minutes: 600 }, { day, minutes: 1320 })
    expect(range).toEqual({ allDay: false, start: `${day}T22:00`, end: "2026-12-13T10:15" })
    expect(draftSegment(range, day)).toEqual({ top: 1320, bottom: 1440 })
    expect(draftSegment(range, "2026-12-13")).toEqual({ top: 0, bottom: 615 })
    expect(draftSegment(range, "2026-12-14")).toBeNull()
  })

  it("ends at midnight without painting the next day", () => {
    const range = dragRange({ day, minutes: 1400 }, { day, minutes: 1439 })
    expect(range.end).toBe("2026-12-13T00:00")
    expect(draftSegment(range, "2026-12-13")).toBeNull()
  })

  it("selects whole days", () => {
    expect(dragRange({ day: "2026-12-14" }, { day })).toEqual({ allDay: true, start: day, end: "2026-12-14" })
  })

  it("turns a click into one hour from the half hour", () => {
    expect(clickRange(day, 500)).toEqual({ allDay: false, start: `${day}T08:00`, end: `${day}T09:00` })
    expect(clickRange(day, 1439).end).toBe("2026-12-13T00:30")
  })
})

describe("past events", () => {
  const now = new Date(at("10:00"))

  it("counts a timed event once it ends", () => {
    expect(isPast(event("a", at("08:00"), at("10:00")), now)).toBe(true)
    expect(isPast(event("b", at("09:00"), at("10:30")), now)).toBe(false)
  })

  it("counts an all-day event after its last day", () => {
    expect(isPast(event("a", "2026-03-01", "2026-03-01", true), now)).toBe(true)
    expect(isPast(event("b", "2026-03-01", "2026-03-02", true), now)).toBe(false)
  })
})

describe("moving an event", () => {
  const timed = { allDay: false, start: "2026-03-02T23:00", end: "2026-03-03T00:30" }

  it("keeps the length and snaps the distance to 15 minutes", () => {
    expect(moveRange(timed, { day: "2026-03-02", minutes: 1400 }, { day: "2026-03-04", minutes: 1338 })).toEqual({
      allDay: false,
      start: "2026-03-04T22:00",
      end: "2026-03-04T23:30",
    })
  })

  it("keeps the time of day between whole days", () => {
    expect(moveRange(timed, { day: "2026-03-02" }, { day: "2026-02-28" })).toEqual({
      allDay: false,
      start: "2026-02-28T23:00",
      end: "2026-03-01T00:30",
    })
    const allDay = { allDay: true, start: "2026-03-02", end: "2026-03-03" }
    expect(moveRange(allDay, { day: "2026-03-02" }, { day: "2026-03-05" })).toEqual({
      allDay: true,
      start: "2026-03-05",
      end: "2026-03-06",
    })
  })
})
