import { describe, expect, it } from "vitest"
import { tableDiagram } from "./table-diagram"

describe("tableDiagram", () => {
  it("puts masters left, children right and never repeats a table", () => {
    const link = (masterTable: string, childTable: string) => ({ masterTable, childTable, masterField: "ID", childField: "ID" })
    const graph = tableDiagram("B", [link("A", "B"), link("B", "C"), link("B", "A"), link("B", "B")])
    expect(graph.nodes.map((n) => [n.id, Math.sign(n.position.x)])).toEqual([["B", 0], ["A", -1], ["C", 1]])
    expect(graph.edges).toHaveLength(3)
  })
})
