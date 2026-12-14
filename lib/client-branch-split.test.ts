import { describe, expect, it } from "vitest"
import { addBranchUsage, branchSlices, type ClientBranchUsage } from "./client-branch-split"

const branches = [
  { id: "a", clientId: "c1", name: "Alfa", color: "#111111", status: true },
  { id: "b", clientId: "c1", name: "Beta", color: "#222222", status: true },
  { id: "old", clientId: "c1", name: "Antiga", color: "#333333", status: false },
]

describe("addBranchUsage", () => {
  it("merges rows of the same client and branch", () => {
    const usage: ClientBranchUsage = {}
    addBranchUsage(usage, "c1", "a", 30)
    addBranchUsage(usage, "c1", "a", 60, 2)
    addBranchUsage(usage, "c1", null, 15)

    expect(usage.c1).toEqual([
      { branchId: "a", minutes: 90, count: 3 },
      { branchId: null, minutes: 15, count: 1 },
    ])
  })
})

describe("branchSlices", () => {
  it("lists active branches with zeros, hides idle inactive ones and appends demands without branch", () => {
    const slices = branchSlices("c1", branches, [
      { branchId: "b", minutes: 120, count: 2 },
      { branchId: null, minutes: 600, count: 1 },
    ])

    expect(slices.map((s) => [s.name, s.minutes])).toEqual([
      ["Beta", 120],
      ["Alfa", 0],
      ["Sem filial", 600],
    ])
  })

  it("keeps an inactive branch that has figures", () => {
    const slices = branchSlices("c1", branches, [{ branchId: "old", minutes: 60, count: 1 }])

    expect(slices[0]).toMatchObject({ name: "Antiga", color: "#333333", minutes: 60 })
  })

  it("lists only active branches when the data has no branch", () => {
    expect(branchSlices("c1", branches).map((s) => s.name)).toEqual(["Alfa", "Beta"])
  })

  it("is empty for a client without branches, even with demands", () => {
    expect(branchSlices("c2", branches, [{ branchId: null, minutes: 60, count: 1 }])).toEqual([])
  })
})
