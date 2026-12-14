import { describe, it } from "node:test"
import assert from "node:assert/strict"

import { autoPickSingle, departmentsForClient, pruneSelection, requestersForDepartments } from "./cascade.ts"
import {
  addDaysYmd,
  formatCurrency,
  formatDate,
  formatDateLong,
  formatHours,
  formatMinutes,
  formatMonthKey,
  formatNumber,
  formatRelative,
  initials,
  parseDecimal,
  weekdayOf,
} from "./format.ts"
import {
  defaultEndDate,
  describeRecurrence,
  endOfMonth,
  expandRecurrence,
  initialRecurrenceState,
  MAX_OCCURRENCES,
  nthWeekdayOfMonth,
  recurrenceError,
  recurrenceOptionLabel,
} from "./recurrence.ts"
import {
  defaultEnd,
  endDateFor,
  roundedNow,
  scheduleError,
  scheduleMinutes,
  shiftStart,
  splitsAtMonthEnd,
} from "./schedule.ts"
import { passwordIsValid } from "./password.ts"
import { devServerFromHostUri, normalizeServerUrl } from "./server-url.ts"
import { priorityLabel, statusColor, statusLabel, usageColor } from "./labels.ts"

describe("format", () => {
  it("dates", () => {
    assert.equal(formatDate("2026-12-05"), "05/12/2026")
    assert.equal(formatDate(null), "—")
    assert.equal(addDaysYmd("2026-12-31", 1), "2027-01-01")
    assert.equal(addDaysYmd("2028-03-01", -1), "2028-02-29")
    assert.equal(weekdayOf("2026-12-12"), 6)
    const now = new Date(2026, 11, 12, 10, 0)
    assert.equal(formatDateLong("2026-12-12", now), "Hoje")
    assert.equal(formatDateLong("2026-12-11", now), "Ontem")
    assert.equal(formatDateLong("2026-12-13", now), "Amanhã")
    assert.equal(formatDateLong("2026-12-04", now), "Sexta-feira, 4 de dezembro de 2026")
    assert.equal(formatMonthKey("2026-03"), "Março de 2026")
  })

  it("relative times", () => {
    const now = new Date("2026-12-12T12:00:00Z")
    assert.equal(formatRelative("2026-12-12T11:59:40Z", now), "agora")
    assert.equal(formatRelative("2026-12-12T11:55:00Z", now), "há 5 min")
    assert.equal(formatRelative("2026-12-12T09:00:00Z", now), "há 3 h")
    assert.equal(formatRelative("2026-12-11T09:00:00Z", now), "ontem")
    assert.equal(formatRelative("2026-12-09T09:00:00Z", now), "há 3 dias")
  })

  it("hours", () => {
    assert.equal(formatMinutes(90), "1h30")
    assert.equal(formatMinutes(60), "1h")
    assert.equal(formatMinutes(45), "45min")
    assert.equal(formatMinutes(0), "0h")
    assert.equal(formatMinutes(605), "10h05")
    assert.equal(formatHours(1.5), "1h30")
    assert.equal(formatHours(Number.NaN), "0h")
  })

  it("numbers and money", () => {
    assert.equal(formatNumber(1234.5), "1.234,5")
    assert.equal(formatNumber(1234567), "1.234.567")
    assert.equal(formatNumber(-12.25, 2), "-12,25")
    assert.equal(formatCurrency(1500), "R$ 1.500,00")
    assert.equal(formatCurrency(0.5), "R$ 0,50")
    assert.equal(parseDecimal("1.234,56"), 1234.56)
    assert.equal(parseDecimal("1234.56"), 1234.56)
    assert.equal(parseDecimal("1,5"), 1.5)
    assert.equal(parseDecimal("R$ 10"), 10)
    assert.ok(Number.isNaN(parseDecimal("")))
    assert.ok(Number.isNaN(parseDecimal("abc")))
  })

  it("initials", () => {
    assert.equal(initials("Maria da Silva"), "MS")
    assert.equal(initials("ana"), "A")
    assert.equal(initials("  "), "?")
  })
})

describe("schedule", () => {
  it("minutes and errors", () => {
    assert.equal(scheduleMinutes("09:00", "10:30", false), 90)
    assert.equal(scheduleMinutes("22:00", "01:00", true), 180)
    assert.equal(scheduleError("09:00", "10:00", false), null)
    assert.match(scheduleError("10:00", "09:00", false) ?? "", /depois do início/)
    assert.match(scheduleError("10:00", "10:00", false) ?? "", /depois do início/)
    assert.equal(scheduleError("10:00", "10:00", true), null)
    assert.match(scheduleError("10:00", "11:00", true) ?? "", /24 horas/)
    assert.match(scheduleError("9:00", "10:00", false) ?? "", /início/)
  })

  it("end dates and defaults", () => {
    assert.equal(endDateFor("2026-12-31", true), "2027-01-01")
    assert.equal(endDateFor("2026-12-31", false), undefined)
    assert.equal(defaultEnd("23:30"), "00:30")
    assert.equal(defaultEnd("09:15"), "10:15")
    assert.equal(roundedNow(new Date(2026, 0, 1, 14, 7)), "14:00")
    assert.equal(roundedNow(new Date(2026, 0, 1, 14, 59)), "14:45")
    assert.equal(splitsAtMonthEnd("2026-12-31", true, "02:00"), true)
    assert.equal(splitsAtMonthEnd("2026-12-31", true, "00:00"), false)
    assert.equal(splitsAtMonthEnd("2026-12-30", true, "02:00"), false)
  })
})

describe("cascade", () => {
  const departments = [
    { id: "d1", clientIds: ["c1"], requesterIds: ["r1", "r2"] },
    { id: "d2", clientIds: ["c1", "c2"], requesterIds: ["r3"] },
    { id: "d3", clientIds: ["c2"], requesterIds: ["r1"] },
  ]
  const requesters = [
    { id: "r1", clientIds: ["c1", "c2"] },
    { id: "r2", clientIds: ["c1"] },
    { id: "r3", clientIds: ["c2"] },
  ]

  it("narrows to the filial; none marked for the client = every filial", () => {
    const list = [
      { id: "d1", clientIds: ["c1"], requesterIds: [], branches: [{ branchId: "b1", clientId: "c1" }] },
      { id: "d2", clientIds: ["c1"], requesterIds: [], branches: [{ branchId: "x1", clientId: "c2" }] },
    ]
    assert.deepEqual(
      departmentsForClient(list, "c1", [], "b2").map((d) => d.id),
      ["d2"]
    )
    assert.deepEqual(
      departmentsForClient(list, "c1", ["d1"], "b2").map((d) => d.id),
      ["d1", "d2"]
    )
  })

  it("departments for a client", () => {
    assert.deepEqual(
      departmentsForClient(departments, "c1").map((d) => d.id),
      ["d1", "d2"]
    )
    assert.deepEqual(
      departmentsForClient(departments, "c2", ["d1"]).map((d) => d.id),
      ["d1", "d2", "d3"]
    )
  })

  it("requesters of the client linked to the selected departments", () => {
    assert.deepEqual(
      requestersForDepartments(requesters, departments, "c1", ["d1"]).map((r) => r.id),
      ["r1", "r2"]
    )
    // r3 is linked to d2 but does not belong to c1.
    assert.deepEqual(
      requestersForDepartments(requesters, departments, "c1", ["d2"]).map((r) => r.id),
      []
    )
    assert.deepEqual(
      requestersForDepartments(requesters, departments, "c1", []).map((r) => r.id),
      []
    )
    assert.deepEqual(
      requestersForDepartments(requesters, departments, "c1", [], ["r3"]).map((r) => r.id),
      ["r3"]
    )
  })

  it("prune and auto pick", () => {
    assert.deepEqual(pruneSelection(["a", "b"], [{ id: "b" }]), ["b"])
    assert.deepEqual(autoPickSingle([], [{ id: "x" }]), ["x"])
    assert.deepEqual(autoPickSingle([], [{ id: "x" }, { id: "y" }]), [])
    assert.deepEqual(autoPickSingle(["y"], [{ id: "x" }]), ["y"])
  })
})

describe("recurrence (same results as the web)", () => {
  it("labels", () => {
    assert.equal(recurrenceOptionLabel("WEEKLY", "2026-12-04"), "Semanal: cada sexta-feira")
    assert.equal(recurrenceOptionLabel("MONTHLY_NTH_WEEKDAY", "2026-12-04"), "Mensal no(a) primeiro(a) sexta-feira")
    assert.equal(recurrenceOptionLabel("MONTHLY_NTH_WEEKDAY", "2026-12-29"), "Mensal no(a) último(a) terça-feira")
    assert.equal(recurrenceOptionLabel("YEARLY", "2026-12-04"), "Anual em 4 de dezembro")
    assert.equal(nthWeekdayOfMonth("2026-12-29"), -1)
    assert.equal(nthWeekdayOfMonth("2026-12-22"), 4)
    assert.equal(
      describeRecurrence({ frequency: "DAILY", startDate: "2026-12-01", endDate: "2026-12-31" }),
      "Todos os dias até 31/12/2026"
    )
  })

  it("expansion", () => {
    assert.equal(expandRecurrence({ frequency: "DAILY", startDate: "2026-12-01", endDate: "2026-12-31" }).length, 31)
    assert.equal(expandRecurrence({ frequency: "WEEKDAYS", startDate: "2026-12-01", endDate: "2026-12-31" }).length, 23)
    assert.deepEqual(
      expandRecurrence({ frequency: "MONTHLY_NTH_WEEKDAY", startDate: "2026-12-04", endDate: "2027-02-28" }),
      ["2026-12-04", "2027-01-01", "2027-02-05"]
    )
    assert.deepEqual(
      expandRecurrence({ frequency: "CUSTOM", weekdays: [1, 3], startDate: "2026-12-07", endDate: "2026-12-13" }),
      ["2026-12-07", "2026-12-09"]
    )
    const tooMany = expandRecurrence({ frequency: "DAILY", startDate: "2026-01-01", endDate: "2028-12-31" })
    assert.equal(tooMany.length, MAX_OCCURRENCES + 1)
    assert.equal(endOfMonth("2026-12-04", 2), "2027-02-28")
  })
})

describe("server url", () => {
  it("assumes https and trims", () => {
    assert.deepEqual(normalizeServerUrl(" perschtech.vercel.app/ "), { ok: true, url: "https://perschtech.vercel.app" })
    assert.deepEqual(normalizeServerUrl("HTTPS://Example.com:8443/app/"), {
      ok: true,
      url: "https://example.com:8443/app",
    })
  })
  it("http only for local addresses", () => {
    assert.deepEqual(normalizeServerUrl("http://192.168.0.10:3000"), { ok: true, url: "http://192.168.0.10:3000" })
    assert.deepEqual(normalizeServerUrl("http://localhost:3000"), { ok: true, url: "http://localhost:3000" })
    assert.equal(normalizeServerUrl("http://example.com").ok, false)
  })
  it("local address without scheme uses http (dev server has no https)", () => {
    assert.deepEqual(normalizeServerUrl("192.168.1.41:3000"), { ok: true, url: "http://192.168.1.41:3000" })
    assert.deepEqual(normalizeServerUrl("meu-mac.local:3000/"), { ok: true, url: "http://meu-mac.local:3000" })
    assert.deepEqual(normalizeServerUrl("perschtech.vercel.app"), { ok: true, url: "https://perschtech.vercel.app" })
  })
  it("dev server from the Metro host", () => {
    assert.equal(devServerFromHostUri("192.168.1.41:8081"), "http://192.168.1.41:3000")
    assert.equal(devServerFromHostUri("exp://10.0.0.5:8081/--/"), "http://10.0.0.5:3000")
    assert.equal(devServerFromHostUri("abc-anonymous-8081.exp.direct"), null)
    assert.equal(devServerFromHostUri(undefined), null)
  })
  it("rejects garbage", () => {
    assert.equal(normalizeServerUrl("").ok, false)
    assert.equal(normalizeServerUrl("ftp://x.com").ok, false)
    assert.equal(normalizeServerUrl("https://exa mple.com").ok, false)
  })
})

describe("labels", () => {
  it("maps known values and falls back", () => {
    assert.equal(statusLabel("COMPLETED"), "Concluída")
    assert.equal(statusLabel("WHATEVER"), "WHATEVER")
    assert.equal(statusColor("WHATEVER"), "#6b7280")
    assert.equal(priorityLabel("URGENT"), "Urgente")
    assert.equal(usageColor(79), "#22c55e")
    assert.equal(usageColor(100), "#ef4444")
  })
})

describe("recurrence form state", () => {
  it("defaults like the web form", () => {
    assert.equal(defaultEndDate("2026-12-04"), "2026-12-31")
    assert.equal(defaultEndDate("2026-12-31"), "2027-01-31")
    assert.deepEqual(initialRecurrenceState("2026-12-04"), {
      enabled: false,
      frequency: "WEEKDAYS",
      weekdays: [5],
      endDate: "2026-12-31",
    })
  })
  it("errors", () => {
    const base = { enabled: true, frequency: "DAILY" as const, weekdays: [], endDate: "2026-12-31" }
    assert.equal(recurrenceError({ ...base, enabled: false }, "2026-12-04"), null)
    assert.equal(recurrenceError(base, "2026-12-04"), null)
    assert.match(recurrenceError({ ...base, endDate: "2026-12-01" }, "2026-12-04") ?? "", /igual ou depois/)
    assert.match(recurrenceError({ ...base, frequency: "CUSTOM" }, "2026-12-04") ?? "", /dia da semana/)
    assert.match(recurrenceError({ ...base, endDate: "2029-01-01" }, "2026-12-04") ?? "", /Máximo/)
    assert.match(
      recurrenceError({ ...base, frequency: "WEEKDAYS", endDate: "2026-12-06" }, "2026-12-05") ?? "",
      /Nenhuma data/
    )
  })
})

describe("password rules (same as the web)", () => {
  it("validates", () => {
    assert.equal(passwordIsValid("NovaSenha@2026"), true)
    assert.equal(passwordIsValid("curta1!"), false)
    assert.equal(passwordIsValid("semnumero@A"), false)
    assert.equal(passwordIsValid("SemEspecial1"), false)
    assert.equal(passwordIsValid("a".repeat(30) + "A1!"), false)
  })
})

describe("shiftStart", () => {
  it("keeps the duration and flags the next day", () => {
    assert.deepEqual(shiftStart("08:00", "09:30", false, "10:00"), {
      startTime: "10:00",
      endTime: "11:30",
      nextDay: false,
    })
    assert.deepEqual(shiftStart("08:00", "09:00", false, "23:00"), {
      startTime: "23:00",
      endTime: "00:00",
      nextDay: true,
    })
    assert.deepEqual(shiftStart("22:00", "02:00", true, "08:00"), {
      startTime: "08:00",
      endTime: "12:00",
      nextDay: false,
    })
    assert.deepEqual(shiftStart("09:00", "08:00", false, "10:00"), {
      startTime: "10:00",
      endTime: "08:00",
      nextDay: false,
    })
  })
})
