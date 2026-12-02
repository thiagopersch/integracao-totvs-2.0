import { describe, expect, it } from "vitest"
import {
  filterRow,
  linksMatchConfig,
  PRIMARY_KEY_PATTERN,
  processoScopeValues,
  relatedTablesFor,
  rowInScope,
  visibleColumns,
  type ChecklistEntryLike,
} from "@/lib/share/checklist-projection"

const tables = [
  {
    name: "SPSProcessoSeletivo",
    fields: [
      { name: "CODCOLIGADA", caption: "Coligada", isPrimaryKey: true, type: "short" },
      { name: "IDPS", caption: "Id", isPrimaryKey: true, type: "int" },
      { name: "NOME", caption: "Nome", isPrimaryKey: false, type: "string" },
      { name: "SENHAINTERNA", caption: "Senha", isPrimaryKey: false, type: "string" },
    ],
  },
  {
    name: "SPSFormaInscricaoPS",
    fields: [
      { name: "IDPS", caption: "Id", isPrimaryKey: true, type: "int" },
      { name: "VALOR", caption: "Valor", isPrimaryKey: false, type: "string" },
      { name: "TOKEN", caption: "Token", isPrimaryKey: false, type: "string" },
    ],
  },
]

const entries: ChecklistEntryLike[] = [
  {
    dataserverCode: "PS",
    fields: [
      { table: "SPSProcessoSeletivo", name: "NOME" },
      { table: "SPSFormaInscricaoPS", name: "VALOR" },
    ],
    links: [],
  },
  {
    dataserverCode: "AREA",
    fields: [],
    links: [{ parentCode: "PS", fields: [{ parent: "IDPS", child: "IDPS" }] }],
  },
]

describe("visibleColumns", () => {
  const visible = visibleColumns(entries, "PS", tables)

  it("shows what the checklist picked plus the primary keys", () => {
    expect(visible.get("spsprocessoseletivo")).toEqual(new Set(["nome", "codcoligada", "idps"]))
    expect(visible.get("spsformainscricaops")).toEqual(new Set(["valor", "idps"]))
  })

  it("hides every column the checklist did not pick", () => {
    expect(visible.get("spsprocessoseletivo")?.has("senhainterna")).toBe(false)
    expect(visible.get("spsformainscricaops")?.has("token")).toBe(false)
  })

  it("keeps the main-table columns other Data Servers are linked by", () => {
    const onlyKeys = visibleColumns([{ dataserverCode: "PS", fields: [], links: [] }, entries[1]], "PS", tables)
    expect(onlyKeys.get("spsprocessoseletivo")?.has("idps")).toBe(true)
  })
})

describe("filterRow", () => {
  const visible = visibleColumns(entries, "PS", tables)
  const row = { CODCOLIGADA: "1", IDPS: "7", NOME: "Vestibular", SENHAINTERNA: "segredo" }

  it("drops hidden columns, matching names case-insensitively", () => {
    expect(filterRow(row, visible.get("spsprocessoseletivo"))).toEqual({ CODCOLIGADA: "1", IDPS: "7", NOME: "Vestibular" })
    expect(filterRow({ nome: "x", senhainterna: "y" }, visible.get("spsprocessoseletivo"))).toEqual({ nome: "x" })
  })

  it("returns nothing for a table the visitor has no column of", () => {
    expect(filterRow(row, undefined)).toEqual({})
  })
})

describe("relatedTablesFor", () => {
  const visible = visibleColumns(entries, "PS", tables)
  const meta = tables

  it("returns only requested, non-main tables with just their visible fields", () => {
    const result = relatedTablesFor(visible, meta, ["SPSFormaInscricaoPS"])
    expect(result.map((t) => t.name)).toEqual(["SPSFormaInscricaoPS"])
    expect(result[0].fields.map((f) => f.name)).toEqual(["IDPS", "VALOR"])
  })

  it("never serves the main table or a table that was not asked for", () => {
    expect(relatedTablesFor(visible, meta, ["SPSProcessoSeletivo"])).toEqual([])
    expect(relatedTablesFor(visible, meta, ["TabelaQueNaoExiste"])).toEqual([])
  })

  it("matches names case-insensitively", () => {
    expect(relatedTablesFor(visible, meta, ["spsformainscricaops"])).toHaveLength(1)
  })

  it("drops a table with nothing visible", () => {
    const other = visibleColumns([{ dataserverCode: "PS", fields: [], links: [] }], "PS", [meta[0], { name: "Oculta", fields: [{ name: "X", caption: "X", isPrimaryKey: false, type: "string" }] }])
    expect(relatedTablesFor(other, [meta[0], { name: "Oculta", fields: [{ name: "X", caption: "X", isPrimaryKey: false, type: "string" }] }], ["Oculta"])).toEqual([])
  })
})

describe("processo scope", () => {
  const entry = entries[0]
  const scope = processoScopeValues(entry, { CODCOLIGADA: "1", IDPS: "7" }, ["CODCOLIGADA", "IDPS", "NOME"])

  it("keeps the processo values that name main-table columns", () => {
    expect(scope).toEqual({ CODCOLIGADA: "1", IDPS: "7" })
    expect(processoScopeValues(entry, { CODCOLIGADA: "1", IDPS: "7" }, ["NOME"])).toEqual({})
  })

  it("rejects a row of another processo, accepts one without the column", () => {
    expect(rowInScope({ CODCOLIGADA: "1", IDPS: "7" }, scope)).toBe(true)
    expect(rowInScope({ CODCOLIGADA: "1", IDPS: "8" }, scope)).toBe(false)
    expect(rowInScope({ codcoligada: "2", idps: "7" }, scope)).toBe(false)
    expect(rowInScope({ NOME: "sem chaves" }, scope)).toBe(true)
  })
})

describe("linksMatchConfig", () => {
  const entry = entries[1]

  it("accepts exactly the configured links, in order, ignoring case", () => {
    expect(linksMatchConfig(entry, [{ fields: ["idps"], tuples: [["7"]] }])).toBe(true)
  })

  it("rejects links that change which columns filter the Data Server", () => {
    expect(linksMatchConfig(entry, [{ fields: ["SENHA"], tuples: [["x"]] }])).toBe(false)
    expect(linksMatchConfig(entry, [{ fields: ["IDPS", "NOME"], tuples: [["7", "x"]] }])).toBe(false)
    expect(linksMatchConfig(entry, [])).toBe(false)
    expect(linksMatchConfig(entry, undefined)).toBe(false)
    expect(linksMatchConfig(entries[0], [{ fields: ["IDPS"], tuples: [["7"]] }])).toBe(false)
  })

  it("an unlinked Data Server takes no links", () => {
    expect(linksMatchConfig(entries[0], undefined)).toBe(true)
    expect(linksMatchConfig(entries[0], [])).toBe(true)
  })
})

describe("primary key shape", () => {
  it("allows plain key values and refuses markup or filter syntax", () => {
    for (const ok of ["1;1052", "1;12;ABC-2", "A B;3"]) expect(PRIMARY_KEY_PATTERN.test(ok)).toBe(true)
    for (const bad of ["", "<x>", "1' OR '1'='1", "a".repeat(201), "1;2\n3", "&amp;"]) expect(PRIMARY_KEY_PATTERN.test(bad)).toBe(false)
  })
})
