import * as XLSX from "xlsx"

/** TOTVS RM table relationships (GLINKSREL) — same layout as the reference spreadsheet:
 *  MASTERTABLE | CHILDTABLE | MASTERFIELD | CHILDFIELD. Fields are comma-separated lists for composite
 *  links. Pure helpers (client and server). */

export interface TableLinkRow {
  masterTable: string
  childTable: string
  masterField: string
  childField: string
}

export const TABLE_LINK_HEADERS = ["MASTERTABLE", "CHILDTABLE", "MASTERFIELD", "CHILDFIELD"] as const

/** Row id used by the grid and the actions: "MASTER|CHILD|MASTERFIELD|CHILDFIELD". */
export function tableLinkKey(row: TableLinkRow): string {
  return [row.masterTable, row.childTable, row.masterField, row.childField].join("|")
}

export function parseTableLinkKey(key: string): TableLinkRow | null {
  const parts = key.split("|")
  if (parts.length !== 4 || parts.some((p) => !p)) return null
  const [masterTable, childTable, masterField, childField] = parts
  return { masterTable, childTable, masterField, childField }
}

export function normalizeIdentifier(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toUpperCase()
}

/** "codcoligada, chapa" → "CODCOLIGADA,CHAPA". */
export function normalizeFieldList(value: unknown): string {
  return String(value ?? "")
    .split(",")
    .map((f) => f.trim().toUpperCase())
    .filter(Boolean)
    .join(",")
}

/** "CODCOLIGADA,CHAPA" → ["CODCOLIGADA","CHAPA"]. */
export function splitFields(list: string): string[] {
  return list
    .split(",")
    .map((f) => f.trim())
    .filter(Boolean)
}

/** A join pairs the fields by position (1st master field ↔ 1st child field), so both lists must have the
 *  same size and no repeated field on either side. Returns the problem, or null when the link is valid. */
export function tableLinkFieldsProblem(row: Pick<TableLinkRow, "masterField" | "childField">): string | null {
  const master = splitFields(row.masterField)
  const child = splitFields(row.childField)
  if (master.length !== child.length) {
    return `Campo mestre tem ${master.length} campo(s) e campo filho ${child.length}: o 1º campo mestre liga com o 1º filho, e assim por diante`
  }
  if (new Set(master).size !== master.length || new Set(child).size !== child.length) {
    return "Há campo repetido na lista"
  }
  return null
}

/** `ON` condition of a join: `C.F1 = M.F1 AND C.F2 = M.F2`, fields paired by position, in the registered order. */
export function buildJoinOn(link: TableLinkRow, masterAlias: string, childAlias: string): string {
  const master = splitFields(link.masterField)
  const child = splitFields(link.childField)
  return master.map((field, i) => `${childAlias}.${child[i]} = ${masterAlias}.${field}`).join(" AND ")
}

/** The link between two tables in either direction (the registry stores one direction only), ready to use
 *  with the aliases given for `a` and `b`. With several candidates the one with the most fields wins. */
export function resolveLink(
  links: TableLinkRow[],
  a: { table: string; alias: string },
  b: { table: string; alias: string }
): { link: TableLinkRow; on: string } | null {
  const ta = a.table.toUpperCase()
  const tb = b.table.toUpperCase()
  const candidates = links
    .filter(
      (l) =>
        ((l.masterTable === ta && l.childTable === tb) || (l.masterTable === tb && l.childTable === ta)) &&
        !tableLinkFieldsProblem(l)
    )
    .sort((x, y) => splitFields(y.masterField).length - splitFields(x.masterField).length)
  const link = candidates[0]
  if (!link) return null
  const masterIsA = link.masterTable === ta
  const on = masterIsA ? buildJoinOn(link, a.alias, b.alias) : buildJoinOn(link, b.alias, a.alias)
  return { link, on }
}

/** Reads a .csv / .xlsx / .xls of the relationships. Header names are matched case- and accent-insensitively;
 *  rows missing any of the four values (or containing "|", or whose field lists don't pair up) are skipped;
 *  the last duplicate wins. */
export function parseTableLinksFile(data: ArrayBuffer | Uint8Array): {
  rows: TableLinkRow[]
  read: number
  skipped: number
} {
  const workbook = XLSX.read(data, { type: "array", raw: true, codepage: 65001 })
  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  if (!sheet) return { rows: [], read: 0, skipped: 0 }
  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: false })

  const byKey = new Map<string, TableLinkRow>()
  let skipped = 0
  for (const r of raw) {
    const keys = Object.fromEntries(
      Object.entries(r).map(([k, v]) => [k.trim().toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, ""), v])
    )
    const row: TableLinkRow = {
      masterTable: normalizeIdentifier(keys.MASTERTABLE),
      childTable: normalizeIdentifier(keys.CHILDTABLE),
      masterField: normalizeFieldList(keys.MASTERFIELD),
      childField: normalizeFieldList(keys.CHILDFIELD),
    }
    if (
      !row.masterTable ||
      !row.childTable ||
      !row.masterField ||
      !row.childField ||
      Object.values(row).some((v) => v.includes("|")) ||
      tableLinkFieldsProblem(row)
    ) {
      skipped++
      continue
    }
    byKey.set(tableLinkKey(row), row)
  }
  return { rows: [...byKey.values()], read: raw.length, skipped }
}

function csvCell(value: string): string {
  return /[",;\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

export function tableLinkCsvHeader(): string {
  return TABLE_LINK_HEADERS.join(",") + "\r\n"
}

export function tableLinkCsvLines(rows: TableLinkRow[]): string {
  return rows
    .map((r) => [r.masterTable, r.childTable, r.masterField, r.childField].map(csvCell).join(",") + "\r\n")
    .join("")
}
