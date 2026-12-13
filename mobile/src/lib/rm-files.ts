/**
 * The dictionary and table-relationship spreadsheets, parsed on the device like the web parses them
 * in the browser (lib/totvs-dictionary.ts and lib/totvs-table-links.ts): the files are larger than
 * the server's request limit, so only the rows go up, in batches. The server validates them again.
 */
import * as XLSX from "xlsx"

export type RmFileKind = "dictionary" | "table-links"

export type Parsed = { rows: Record<string, string>[]; read: number; skipped: number }

const clean = (value: unknown) =>
  String(value ?? "")
    .trim()
    .toUpperCase()

const fieldList = (value: unknown) => String(value ?? "").split(",").map(clean).filter(Boolean).join(",")

const headerName = (name: string) => clean(name).normalize("NFD").replace(/[̀-ͯ]/g, "")

function sheetRows(data: Uint8Array): Record<string, unknown>[] {
  const workbook = XLSX.read(data, { type: "array", raw: true, codepage: 65001 })
  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  if (!sheet) return []
  return XLSX.utils
    .sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: false })
    .map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [headerName(k), v])))
}

/** A link's field lists pair up by position: same size, no field twice. */
function pairs(master: string, child: string) {
  const a = master.split(",")
  const b = child.split(",")
  return a.length === b.length && new Set(a).size === a.length && new Set(b).size === b.length
}

function parseRow(kind: RmFileKind, raw: Record<string, unknown>): [string, Record<string, string>] | null {
  if (kind === "dictionary") {
    const table = clean(raw.TABELA)
    const column = clean(raw.COLUNA)
    if (!table || !column || table.includes("|") || column.includes("|")) return null
    return [`${table}|${column}`, { table, column, description: String(raw.DESCRICAO ?? "").trim() }]
  }
  const row = {
    masterTable: clean(raw.MASTERTABLE),
    childTable: clean(raw.CHILDTABLE),
    masterField: fieldList(raw.MASTERFIELD),
    childField: fieldList(raw.CHILDFIELD),
  }
  const values = Object.values(row)
  if (values.some((v) => !v || v.includes("|")) || !pairs(row.masterField, row.childField)) return null
  return [values.join("|"), row]
}

/** Rows without the required columns are skipped; the last duplicate wins. */
export function parseRmFile(kind: RmFileKind, data: Uint8Array): Parsed {
  const raw = sheetRows(data)
  const byKey = new Map<string, Record<string, string>>()
  let skipped = 0
  for (const r of raw) {
    const parsed = parseRow(kind, r)
    if (parsed) byKey.set(...parsed)
    else skipped++
  }
  return { rows: [...byKey.values()], read: raw.length, skipped }
}
