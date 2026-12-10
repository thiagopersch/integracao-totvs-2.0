import { extractSql, stripCommentsAndStrings } from "@/lib/sql-docs/extract-tables"
import type { TableLinkRow } from "@/lib/totvs-table-links"

/**
 * Rules of the permissions query the AI writes: which tables it may read, the columns the permission
 * tree expects back and what makes a SQL safe to save in the client's RM. Pure — no database.
 */

export const PERMISSION_BASE_TABLES = [
  "GUSUARIO",
  "GPERMIS",
  "GUSRPERFIL",
  "GPERFIL",
  "GSISTEMA",
  "GCOLIGADA",
  "GMENU",
  "GFUNCTIONALITY",
  "GAUTZMENU_SYNC",
]

/** Tables whose relationships are followed. User, system and coligada link to half the database. */
export const PERMISSION_EXPANSION_TABLES = [
  "GPERMIS",
  "GUSRPERFIL",
  "GPERFIL",
  "GMENU",
  "GFUNCTIONALITY",
  "GAUTZMENU_SYNC",
]

const MAX_RELATED_TABLES = 20

export const PERMISSION_OUTPUT_COLUMNS = [
  "CODCOLIGADA",
  "CODSISTEMA",
  "SUPERVISOR",
  "CODPERFIL",
  "NOMEPERFIL",
  "TAGMENU",
  "PERMISSIONID",
  "FUNCIONALIDADE",
  "GRUPO",
  "HABILITADO",
]

/** Columns that hold passwords or keys — never sent to the model nor accepted in the SQL. */
export const isSecretColumn = (column: string) => /SENHA|PASSWORD|PASSWD|SECRET|TOKEN|SALT|HASH/i.test(column)

/** The base tables plus the global (G*) tables linked to the permission ones. */
export function permissionTables(links: TableLinkRow[]): string[] {
  const known = new Set(PERMISSION_BASE_TABLES)
  const follow = new Set(PERMISSION_EXPANSION_TABLES)
  const related = new Set<string>()
  for (const { masterTable, childTable } of links) {
    for (const [from, to] of [
      [masterTable, childTable],
      [childTable, masterTable],
    ]) {
      if (follow.has(from) && !known.has(to) && to.startsWith("G")) related.add(to)
    }
  }
  return [...PERMISSION_BASE_TABLES, ...[...related].sort().slice(0, MAX_RELATED_TABLES)]
}

const FORBIDDEN =
  /\b(INSERT|UPDATE|DELETE|MERGE|DROP|ALTER|CREATE|TRUNCATE|EXEC|EXECUTE|GRANT|REVOKE|DENY|INTO|DECLARE|WAITFOR|OPENROWSET|OPENQUERY|OPENDATASOURCE|SHUTDOWN|BACKUP|RESTORE)\b/i

/** Why a SQL can't be saved/run as the permissions query, or null. */
export function permissionSqlProblem(sql: string, allowedTables: string[]): string | null {
  const clean = stripCommentsAndStrings(sql).trim().replace(/;\s*$/, "")
  if (!clean) return "A SQL está vazia"
  if (!/^(SELECT|WITH)\b/i.test(clean)) return "A consulta precisa ser um SELECT"
  if (clean.includes(";")) return "A consulta precisa ter um único comando"
  const forbidden = FORBIDDEN.exec(clean)
  if (forbidden) return `Comando não permitido na consulta: ${forbidden[1].toUpperCase()}`
  if (/(\bSELECT(\s+DISTINCT)?\s+|,\s*|\.\s*)\*/i.test(clean)) return "Liste as colunas: SELECT * não é permitido"
  const extraction = extractSql(sql)
  const secret = [...extraction.identifiers].find(isSecretColumn)
  if (secret) return `A consulta não pode ler a coluna ${secret}`
  const allowed = new Set(allowedTables.map((t) => t.toUpperCase()))
  const outside = extraction.tables.map((t) => t.name).filter((t) => !allowed.has(t))
  if (outside.length) return `Tabelas fora do permissionamento: ${outside.join(", ")}`
  return null
}

/** Comparable form of a SQL: no comments, uniform spacing and case (string literals untouched). */
export function normalizeSql(sql: string): string {
  const tokens = sql.match(/'(?:[^']|'')*'|--[^\n]*|\/\*[\s\S]*?\*\/|[A-Za-z0-9_$#@:[\]"]+|\S/g) ?? []
  return tokens
    .filter((t) => !t.startsWith("--") && !t.startsWith("/*"))
    .map((t) => (t.startsWith("'") ? t : t.toUpperCase()))
    .join(" ")
    .replace(/( ;)+$/, "")
}

export const sameSql = (a: string, b: string) => normalizeSql(a) === normalizeSql(b)
