import { describe, expect, it } from "vitest"
import { buildCodeTree } from "@/lib/code-tree"

const item = (code: string, value = code) => ({ value, label: code, code })
const view = (codes: string[]) => buildCodeTree(codes.map((c) => item(c))).map((r) => `${"  ".repeat(r.depth)}${r.label}`)

describe("buildCodeTree", () => {
  it("nests codes under the sentence that names their prefix", () => {
    expect(view(["RB.FV.003.0001", "RB", "RB.FV.003", "RB.FV", "RB.FV.001"])).toEqual(["RB", "  RB.FV", "    RB.FV.001", "    RB.FV.003", "      RB.FV.003.0001"])
  })

  it("creates a virtual group only for a prefix with two or more branches", () => {
    const rows = buildCodeTree([item("RB.PS.001"), item("RB.PS.002")])
    expect(rows.map((r) => [r.label, r.depth, r.virtual])).toEqual([
      ["RB.PS", 0, true],
      ["RB.PS.001", 1, false],
      ["RB.PS.002", 1, false],
    ])
    expect(rows[0].leaves).toEqual(["RB.PS.001", "RB.PS.002"])
    expect(view(["AA.BB.001"])).toEqual(["AA.BB.001"])
  })

  it("gives a group row every value below it, keeping repeated codes", () => {
    const rows = buildCodeTree([item("RB", "a"), item("RB", "b"), item("RB.1", "c")])
    expect(rows.map((r) => [r.value, r.depth])).toEqual([
      ["a", 0],
      ["b", 1],
      ["c", 1],
    ])
    expect(rows[0].leaves).toEqual(["a", "b", "c"])
  })
})
