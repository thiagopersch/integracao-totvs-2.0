import { describe, expect, it } from "vitest"
import { errorFingerprint, errorTitle } from "@/lib/rubeus-logs/fingerprint"
import type { RubeusLogRow } from "@/lib/rubeus-logs/types"
import { parseRubeusDate } from "@/lib/rubeus-logs/stored"
import { nextDailyRun, pickDetails, routineWindow } from "./plan"

const row = (id: number, description: string, extra: Partial<RubeusLogRow> = {}) =>
  ({
    id,
    description,
    categories_id: "3",
    categories_title: "Integração",
    person_name: null,
    created_at: "2026-12-08 10:00:00",
    ...extra,
  }) as RubeusLogRow

describe("daily routine decisions", () => {
  it("runs today when the time hasn't passed, tomorrow otherwise (app time zone)", () => {
    // 07:00 in São Paulo is 10:00 UTC.
    expect(nextDailyRun(new Date("2026-12-08T10:00:00Z"), "08:00").toISOString()).toBe("2026-12-08T11:00:00.000Z")
    expect(nextDailyRun(new Date("2026-12-08T11:00:00Z"), "08:00").toISOString()).toBe("2026-12-09T11:00:00.000Z")
  })

  it("reads from the last successful day, or the backfill, never more than 30 days", () => {
    const now = new Date("2026-12-08T11:00:00Z")
    expect(routineWindow(now, null, 7)).toEqual({ from: "2026-12-01", to: "2026-12-09" })
    expect(routineWindow(now, new Date("2026-12-07T11:00:00Z"), 7)).toEqual({ from: "2026-12-07", to: "2026-12-09" })
    expect(routineWindow(now, new Date("2026-01-01T11:00:00Z"), 7).from).toBe("2026-11-08")
  })

  it("fetches one detail of each distinct error before repeating one", () => {
    const rows = [
      row(5, "CPF 111.222.333-44 inválido"),
      row(4, "CPF 999.888.777-66 inválido"),
      row(3, "Timeout após 30 segundos"),
      row(2, "Campo vazio"),
    ]
    const { selected, pending } = pickDetails(rows, new Set([2]), 2)
    expect(selected.map((r) => r.id)).toEqual([5, 3])
    expect(pending).toBe(1)
  })
})

describe("error grouping", () => {
  it("ignores what changes between occurrences and keeps personal data out of the title", () => {
    const a = row(1, "Falha ao matricular Maria Silva (maria@exemplo.test), pedido 123 em 08/12/2026", {
      person_name: "Maria Silva",
    })
    const b = row(2, "Falha ao matricular João Souza (joao@exemplo.test), pedido 987 em 07/12/2026", {
      person_name: "João Souza",
    })
    expect(errorFingerprint(a)).toBe(errorFingerprint(b))
    expect(errorTitle(a)).toBe("Falha ao matricular {pessoa} ({email}), pedido {n} em {data}")
    expect(errorFingerprint(a)).not.toBe(errorFingerprint({ ...a, categories_id: "4" }))
  })

  it("keeps the TOTVS Query code in the title and tells different codes apart", () => {
    const a = row(1, "1-S-RB.PS.IM.01", { categories_title: "TOTVS Query" })
    const b = row(2, "S-1-RB.PS.IM.01", { categories_title: "TOTVS Query" })
    const c = row(3, "1-S-RB.PS.IM.02", { categories_title: "TOTVS Query" })
    expect(errorTitle(a)).toBe("1-S-RB.PS.IM.01")
    expect(errorTitle(b)).toBe("S-1-RB.PS.IM.01")
    expect(errorFingerprint(a)).not.toBe(errorFingerprint(c))
    expect(errorFingerprint(a)).not.toBe(errorFingerprint(b))
    const withPerson = (name: string, n: number) =>
      row(n, `Falha em RB.PS.IM.01 para ${name}, pedido ${n}`, { person_name: name })
    expect(errorFingerprint(withPerson("Maria Silva", 10))).toBe(errorFingerprint(withPerson("João Souza", 99)))
    expect(errorTitle(withPerson("Maria Silva", 10))).toBe("Falha em RB.PS.IM.01 para {pessoa}, pedido {n}")
  })

  it("reads Rubeus local dates in the app time zone", () => {
    expect(parseRubeusDate("2026-12-08 08:00:00")?.toISOString()).toBe("2026-12-08T11:00:00.000Z")
  })
})
