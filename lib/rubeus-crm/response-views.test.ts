import { describe, expect, it } from "vitest"
import { buildGraph } from "./response-graph"
import { cellText, jsonToXmlText, sortRows, statusLabel, toTable, xmlName } from "./response-views"

describe("response-views", () => {
  it("builds XML with repeated elements for arrays and safe names", () => {
    const xml = jsonToXmlText({
      success: true,
      dados: [
        { id: "1", "nome completo": "A" },
        { id: "2", "nome completo": "B" },
      ],
    })
    expect(xml.startsWith('<?xml version="1.0"')).toBe(true)
    expect(xml.match(/<dados>/g)).toHaveLength(2)
    expect(xml).toContain("<nome_completo>A</nome_completo>")
    expect(xmlName("1a b")).toBe("_1a_b")
  })

  it("wraps a non-object root", () => {
    expect(jsonToXmlText([1, 2])).toContain("<resposta>1</resposta>")
  })

  it("finds the first array of objects for the table", () => {
    const table = toTable({
      success: true,
      dados: [
        { id: 1, a: "x" },
        { id: 2, b: null },
      ],
    })!
    expect(table.path).toBe("dados")
    expect(table.columns).toEqual(["id", "a", "b"])
    expect(table.rows).toHaveLength(2)
  })

  it("falls back to the root object as one row", () => {
    const table = toTable({ a: 1, b: { c: 2 } })!
    expect(table.rows).toHaveLength(1)
    expect(cellText(table.rows[0].b)).toBe('{"c":2}')
    expect(toTable(null)).toBeNull()
  })

  it("sorts numerically and keeps blanks last", () => {
    const rows = [{ n: "10" }, { n: "2" }, { n: "" }, { n: "1" }]
    expect(sortRows(rows, "n", "asc").map((r) => r.n)).toEqual(["1", "2", "10", ""])
    expect(sortRows(rows, "n", "desc").map((r) => r.n)).toEqual(["10", "2", "1", ""])
  })

  it("labels the HTTP status with a tone", () => {
    expect(statusLabel(200)).toEqual({ text: "200 OK", tone: "success" })
    expect(statusLabel(404).tone).toBe("warning")
    expect(statusLabel(503).tone).toBe("danger")
    expect(statusLabel(299).text).toBe("299")
  })
})

describe("response-graph", () => {
  it("makes a node per object/array and links children", () => {
    const g = buildGraph({ success: true, dados: [{ id: "1" }, { id: "2" }] })
    expect(g.nodes).toHaveLength(4) // root, dados array, 2 items
    expect(g.edges).toHaveLength(3)
    expect(g.nodes[0].rows).toEqual([{ key: "success", value: "true", kind: "boolean" }])
    expect(g.nodes[1].title).toBe("dados [2]")
    expect(g.truncated).toBe(false)
  })

  it("cuts at the node limit and says so", () => {
    const g = buildGraph({ list: Array.from({ length: 20 }, (_, i) => ({ i })) }, 5)
    expect(g.nodes).toHaveLength(5)
    expect(g.truncated).toBe(true)
  })

  it("handles a scalar root", () => {
    expect(buildGraph("x").nodes[0].rows[0].value).toBe("x")
  })
})
