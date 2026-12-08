import { describe, expect, it } from "vitest"
import { clientHealth, errorSpike, type HealthInput } from "./client-health"

const clean: HealthInput = {
  errors7d: 0,
  newGroups: 0,
  soapCalls: 100,
  soapFailures: 0,
  backupFilters: 4,
  backupFailing: 0,
  contractPercent: 50,
  overdueDemands: 0,
  hoursSinceSync: 3,
}

describe("client health", () => {
  it("is 100 when nothing is wrong and has no score before the first search", () => {
    expect(clientHealth(clean)).toMatchObject({ score: 100, band: "healthy", lines: [] })
    expect(clientHealth({ ...clean, hoursSinceSync: null })).toMatchObject({ score: null, band: "no_data" })
  })

  it("caps each factor and sorts the client into a band", () => {
    const bad = clientHealth({
      ...clean,
      errors7d: 5000,
      newGroups: 40,
      soapFailures: 100,
      backupFailing: 4,
      contractPercent: 130,
      overdueDemands: 30,
      hoursSinceSync: 100,
    })
    expect(bad.lines.map((l) => l.points)).toEqual([25, 15, 20, 15, 10, 10, 5])
    expect(bad).toMatchObject({ score: 0, band: "critical" })
    expect(clientHealth({ ...clean, newGroups: 3, contractPercent: 90, overdueDemands: 5 })).toMatchObject({
      score: 76,
      band: "attention",
    })
  })
})

describe("error spike", () => {
  const rule = { minErrors: 10, factor: 2 }

  it("needs a week of history, a minimum and a jump over the average", () => {
    expect(errorSpike(50, [1, 1, 1], rule)).toBeNull()
    expect(errorSpike(9, [0, 0, 0, 0, 0, 0, 0], rule)).toBeNull()
    expect(errorSpike(15, [10, 10, 10, 10, 10, 10, 10], rule)).toBeNull()
    expect(errorSpike(20, [10, 10, 10, 10, 10, 10, 10], rule)).toEqual({ average: 10 })
  })
})
