import { describe, expect, it } from "vitest"
import { CALENDAR_COLORS, textOn } from "@/lib/agenda/colors"
import { agendaTimeZone, toTime, wallToDate } from "@/lib/agenda/dates"
import {
  contentPatch,
  htmlToText,
  toAgendaCalendar,
  toAgendaEvent,
  timesOf,
  toForm,
  toInsertBody,
} from "@/lib/agenda/events"
import { runInTimeZone } from "@/lib/agenda/zone-context"
import { findFreeSlots, unknownCalendars } from "@/lib/agenda/free-slots"
import {
  NO_RECURRENCE,
  buildRecurrence,
  continuationRule,
  endBefore,
  occurrenceDays,
  parseRecurrence,
  shiftWeekdays,
} from "@/lib/agenda/recurrence"
import type { GEvent } from "@/lib/google-calendar/types"

const iso = (wall: string) => wallToDate(wall).toISOString()

describe("recurrence", () => {
  it("round-trips the supported rules", () => {
    const form = { ...NO_RECURRENCE, freq: "weekly" as const, ends: "until" as const, until: "2026-03-31" }
    const lines = buildRecurrence({ ...form, byDay: ["MO", "WE"] }, false, "2026-03-02")!
    // 23:59:59 in São Paulo (-03:00) is the next day in UTC.
    expect(lines).toEqual(["RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20260401T025959Z"])
    expect(parseRecurrence(lines)).toMatchObject({
      freq: "weekly",
      byDay: ["MO", "WE"],
      ends: "until",
      until: "2026-03-31",
    })
  })

  it("keeps rules it can't edit as custom", () => {
    expect(parseRecurrence(["RRULE:FREQ=MONTHLY;BYDAY=2MO"]).freq).toBe("custom")
    expect(buildRecurrence({ ...NO_RECURRENCE, freq: "custom" }, false, "2026-03-02")).toBeUndefined()
  })

  it("trims a series right before an occurrence, replacing COUNT", () => {
    const lines = ["RRULE:FREQ=DAILY;COUNT=10", "EXDATE:20260305T120000Z"]
    expect(endBefore(lines, { dateTime: "2026-03-06T09:00:00-03:00" })).toEqual([
      "RRULE:FREQ=DAILY;UNTIL=20260306T115959Z",
      "EXDATE:20260305T120000Z",
    ])
    expect(endBefore(["RRULE:FREQ=DAILY"], { date: "2026-03-06" })).toEqual(["RRULE:FREQ=DAILY;UNTIL=20260305"])
  })

  it("continues with the remaining count and moved weekdays", () => {
    expect(continuationRule(["RRULE:FREQ=DAILY;COUNT=10"], 4)).toEqual(["RRULE:FREQ=DAILY;COUNT=6"])
    expect(shiftWeekdays(["RRULE:FREQ=WEEKLY;BYDAY=FR,MO"], 1)).toEqual(["RRULE:FREQ=WEEKLY;BYDAY=SA,TU"])
    expect(shiftWeekdays(["RRULE:FREQ=WEEKLY;BYDAY=MO"], -1)).toEqual(["RRULE:FREQ=WEEKLY;BYDAY=SU"])
  })

  it("expands weekly days, intervals, counts and short months", () => {
    expect(occurrenceDays(["RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4"], "2026-03-04", "2026-12-31")).toEqual([
      "2026-03-04",
      "2026-03-09",
      "2026-03-11",
      "2026-03-16",
    ])
    expect(occurrenceDays(["RRULE:FREQ=DAILY;INTERVAL=2"], "2026-03-01", "2026-03-05")).toEqual([
      "2026-03-01",
      "2026-03-03",
      "2026-03-05",
    ])
    expect(occurrenceDays(["RRULE:FREQ=MONTHLY;COUNT=3"], "2026-01-31", "2026-12-31")).toEqual([
      "2026-01-31",
      "2026-03-31",
      "2026-05-31",
    ])
  })
})

const event: GEvent = {
  id: "e1",
  summary: "Reunião",
  description: "<p>Pauta &amp; itens</p><ul><li>Um</li></ul>",
  start: { dateTime: "2026-03-02T09:00:00-03:00" },
  end: { dateTime: "2026-03-02T10:00:00-03:00" },
  organizer: { email: "eu@exemplo.test", self: true },
  attendees: [
    { email: "eu@exemplo.test", organizer: true, self: true, responseStatus: "accepted" },
    { email: "ana@exemplo.test", responseStatus: "declined" },
  ],
}

describe("events", () => {
  it("shows HTML descriptions as text", () => {
    expect(htmlToText(event.description)).toBe("Pauta & itens\n\n• Um")
    expect(htmlToText('<a href="https://x.test">https://x.test</a>')).toBe("https://x.test")
  })

  it("patches only what changed, keeping the answers of the guests that stay", () => {
    const before = toForm(event)
    expect(contentPatch(event, before, before, "r")).toEqual({})
    const patch = contentPatch(
      event,
      before,
      { ...before, title: "Novo", guests: [...before.guests, "bia@exemplo.test"] },
      "r"
    )
    expect(Object.keys(patch).sort()).toEqual(["attendees", "summary"])
    expect(patch.attendees).toEqual([event.attendees![0], event.attendees![1], { email: "bia@exemplo.test" }])
  })

  it("uses an exclusive end date and explicit time zone", () => {
    const base = { ...toForm(event), meet: false, guests: [], location: "", description: "" }
    expect(toInsertBody({ ...base, allDay: true, start: "2026-03-02", end: "2026-03-03" }, "r")).toMatchObject({
      start: { date: "2026-03-02" },
      end: { date: "2026-03-04" },
    })
    expect(toInsertBody(base, "r").start).toMatchObject({
      dateTime: "2026-03-02T09:00:00-03:00",
      timeZone: "America/Sao_Paulo",
    })
  })

  it("is read-only for out-of-office, foreign organizers and unsafe links", () => {
    const calendar = { id: "c", writable: true }
    expect(toAgendaEvent(event, calendar).canEdit).toBe(true)
    expect(toAgendaEvent({ ...event, eventType: "outOfOffice" }, calendar).canEdit).toBe(false)
    expect(toAgendaEvent({ ...event, organizer: { email: "x@y.test", self: false } }, calendar).canEdit).toBe(false)
    expect(toAgendaEvent({ ...event, htmlLink: "javascript:alert(1)" }, calendar).htmlLink).toBeUndefined()
  })
})

describe("free slots", () => {
  const search = { from: "2026-03-02", to: "2026-03-02", durationMinutes: 60, workStart: "09:00", workEnd: "12:00" }

  it("offers only the times nobody is busy", () => {
    const calendars = {
      a: { busy: [{ start: iso("2026-03-02T09:00"), end: iso("2026-03-02T09:45") }] },
      b: { busy: [{ start: iso("2026-03-02T11:30"), end: iso("2026-03-02T12:00") }] },
    }
    expect(findFreeSlots(calendars, search)).toEqual([{ start: iso("2026-03-02T10:00"), end: iso("2026-03-02T11:00") }])
  })

  it("skips weekends and the past, and reports calendars without an answer", () => {
    expect(findFreeSlots({}, { ...search, from: "2026-03-07", to: "2026-03-08" })).toEqual([])
    expect(findFreeSlots({}, { ...search, now: new Date(iso("2026-03-02T10:15")) })[0].start).toBe(
      iso("2026-03-02T10:30")
    )
    expect(unknownCalendars({ a: { busy: [] }, x: { busy: [], error: "notFound" } })).toEqual(["x"])
  })
})

describe("Google colors", () => {
  const event = { id: "e", start: { date: "2026-03-02" }, end: { date: "2026-03-03" } }

  it("takes the event's own color when it has one", () => {
    expect(toAgendaEvent({ ...event, colorId: "11" }, { id: "c", writable: true }).color).toBe("#d50000")
    expect(toAgendaEvent(event, { id: "c", writable: true }).color).toBeUndefined()
  })

  it("turns the API's classic calendar color into the one on screen", () => {
    expect(toAgendaCalendar({ id: "c", backgroundColor: "#16A765" }).color).toBe(CALENDAR_COLORS["#16a765"])
    expect(toAgendaCalendar({ id: "c", backgroundColor: "#123456" }).color).toBe("#123456")
  })

  it("picks the text that reads on the color", () => {
    expect(textOn("#0b8043")).toBe("#ffffff")
    expect(textOn("#f6bf26")).toBe("#1f1f1f")
  })
})

describe("time zone", () => {
  const instant = "2026-03-02T12:00:00Z"

  it("reads the same instant in the request's zone", () => {
    expect(runInTimeZone("America/Sao_Paulo", () => toTime(instant))).toBe("09:00")
    expect(runInTimeZone("Europe/Lisbon", () => toTime(instant))).toBe("12:00")
  })

  it("falls back to the default for an unknown zone", () => {
    expect(runInTimeZone("Mars/Olympus", agendaTimeZone)).toBe("America/Sao_Paulo")
  })

  it("does not mix concurrent requests", async () => {
    const later = (zone: string, ms: number) =>
      runInTimeZone(zone, () => new Promise((resolve) => setTimeout(() => resolve(toTime(instant)), ms)))
    expect(await Promise.all([later("Europe/Lisbon", 10), later("Asia/Tokyo", 1)])).toEqual(["12:00", "21:00"])
  })

  it("keeps an existing event's own zone", () => {
    const form = { allDay: false, start: "2026-03-02T09:00", end: "2026-03-02T10:00" }
    const original = { start: { timeZone: "Asia/Tokyo" }, end: { timeZone: "Asia/Tokyo" } }
    expect(runInTimeZone("Europe/Lisbon", () => timesOf(form, original).start)).toMatchObject({
      dateTime: "2026-03-02T09:00:00Z",
      timeZone: "Asia/Tokyo",
    })
    expect(runInTimeZone("Europe/Lisbon", () => timesOf(form).start.timeZone)).toBe("Europe/Lisbon")
  })
})
