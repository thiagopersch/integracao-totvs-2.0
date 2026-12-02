import { describe, expect, it } from "vitest"
import { projectShareDemand, type DemandSource } from "@/lib/share/projections"

const named = (id: string) => ({ id, name: `Nome ${id}`, color: "#22c55e" })

/** What the DB hands the projection — with the internal fields a visitor must never receive. */
const source = {
  id: "d1",
  name: "Ajustar boleto",
  date: new Date("2026-03-09T00:00:00.000Z"),
  durationMinutes: 90,
  priority: "HIGH",
  status: "COMPLETED",
  client: named("c1"),
  demandAnalysts: [{ analyst: { ...named("a1"), userId: "user-secret", email: "analista@interno.com" } }],
  demandRequesters: [{ requester: { ...named("r1"), email: "solicitante@cliente.com" } }],
  demandDepartments: [{ department: named("s1") }],
  demandDemandTypes: [{ demandType: named("t1") }],
  project: { code: "PRJ-1", name: "Projeto", color: "#000000", id: "p1", budget: 9999 },
  notes: "anotação interna",
  description: "descrição interna",
  startTime: new Date(),
  recurrence: { id: "rec" },
  demandTags: [{ tag: named("tag") }],
} as unknown as DemandSource

describe("projectShareDemand", () => {
  const row = projectShareDemand(source)

  it("keeps what the client table shows", () => {
    expect(row).toMatchObject({
      id: "d1",
      name: "Ajustar boleto",
      date: "2026-03-09",
      durationMinutes: 90,
      priority: "HIGH",
      status: "COMPLETED",
      project: { code: "PRJ-1", name: "Projeto", color: "#000000" },
    })
    expect(row.analysts).toEqual([named("a1")])
  })

  it("never carries notes, description, user ids, e-mails or recurrence", () => {
    const serialized = JSON.stringify(row)
    for (const secret of ["anotação interna", "descrição interna", "user-secret", "analista@interno.com", "solicitante@cliente.com", "budget", "recurrence", "startTime"]) {
      expect(serialized).not.toContain(secret)
    }
  })

  it("handles a demand without project", () => {
    expect(projectShareDemand({ ...source, project: null }).project).toBeNull()
  })
})
