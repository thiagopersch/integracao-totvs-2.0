import { resolveLink, splitFields, type TableLinkRow } from "@/lib/totvs-table-links"

/**
 * SQL of the Consulta SQL that lists the TBC user's profiles (GPERMIS + GUSRPERFIL + GPERFIL), built
 * from the table relationships registry (/totvs/table-links) instead of hardcoded join conditions.
 * Pure — the caller loads the links and the data dictionary.
 */

const G = { table: "GPERMIS", alias: "G" } as const
const U = { table: "GUSRPERFIL", alias: "U" } as const
const P = { table: "GPERFIL", alias: "P" } as const

/** Columns the SELECT/WHERE read — checked against the data dictionary. */
export const PROFILE_SQL_COLUMNS: { table: string; column: string }[] = [
  { table: G.table, column: "CODCOLIGADA" },
  { table: G.table, column: "CODSISTEMA" },
  { table: G.table, column: "SUPERVISOR" },
  { table: G.table, column: "CODUSUARIO" },
  { table: U.table, column: "CODPERFIL" },
  { table: P.table, column: "NOME" },
]

/** Pairs of tables that need a registered relationship to build the SQL. */
export const PROFILE_SQL_JOINS = [
  [G, U],
  [U, P],
] as const

export const PROFILE_SQL_TABLES = [G.table, U.table, P.table]

export type ProfilesSqlResult = { ok: true; sql: string } | { ok: false; missingLinks: string[] }

/** `ON a = b\n   AND c = d`, laid out like the reference SQL. */
function onClause(on: string): string {
  return on
    .split(" AND ")
    .map((cond, i) => `${i === 0 ? "    ON" : "   AND"} ${cond}`)
    .join("\n")
}

export function buildProfilesSql(links: TableLinkRow[]): ProfilesSqlResult {
  const joins = PROFILE_SQL_JOINS.map(([a, b]) => ({ a, b, resolved: resolveLink(links, a, b) }))
  const missingLinks = joins.filter((j) => !j.resolved).map((j) => `${j.a.table} ↔ ${j.b.table}`)
  if (missingLinks.length) return { ok: false, missingLinks }

  const [gu, up] = joins.map((j) => j.resolved!)
  const sql = `SELECT ${G.alias}.CODCOLIGADA,
       ${G.alias}.CODSISTEMA,
       ${G.alias}.SUPERVISOR,
       ${U.alias}.CODPERFIL,
       ${P.alias}.NOME AS NOMEPERFIL
  FROM ${G.table} ${G.alias}
  LEFT JOIN ${U.table} ${U.alias}
${onClause(gu.on)}
  LEFT JOIN ${P.table} ${P.alias}
${onClause(up.on)}
 WHERE ${G.alias}.CODUSUARIO = :CODUSUARIO
 ORDER BY ${G.alias}.CODSISTEMA, ${G.alias}.CODCOLIGADA, ${U.alias}.CODPERFIL`
  return { ok: true, sql }
}

/** Columns of `PROFILE_SQL_COLUMNS` (plus the join fields) the dictionary doesn't know — a warning, never a blocker,
 *  since the dictionary may simply not be imported for a table. Tables absent from the dictionary are not reported. */
export function missingDictionaryColumns(
  dictionary: { table: string; columns: { column: string }[] }[],
  links: TableLinkRow[]
): string[] {
  const byTable = new Map(dictionary.map((d) => [d.table, new Set(d.columns.map((c) => c.column))]))
  const wanted = [...PROFILE_SQL_COLUMNS]
  for (const [a, b] of PROFILE_SQL_JOINS) {
    const link = resolveLink(links, a, b)?.link
    if (!link) continue
    for (const f of splitFields(link.masterField)) wanted.push({ table: link.masterTable, column: f })
    for (const f of splitFields(link.childField)) wanted.push({ table: link.childTable, column: f })
  }
  const missing = new Set<string>()
  for (const { table, column } of wanted) {
    const columns = byTable.get(table)
    if (columns && !columns.has(column)) missing.add(`${table}.${column}`)
  }
  return [...missing].sort()
}
