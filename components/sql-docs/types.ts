import type { SqlDocEntry, SqlDocSource } from "@/lib/sql-docs/types"
import { parseTotvsSqlFile } from "@/lib/sql-docs/totvs-sql-file"

/** File types accepted by the SQL inputs (plain SQL/text and TOTVS RM `.TotvsSQL` exports). */
export const SQL_FILE_ACCEPT = ".sql,.txt,.TotvsSQL,.totvssql,text/plain,application/sql"

export type QueryItemStatus = "idle" | "analyzing" | "done" | "error"

/** One query on the page: what the user provided plus the analysis state. */
export interface QueryItem {
  id: string
  source: SqlDocSource
  fileName?: string
  sentenceId?: string
  /** Card starts closed — set on big imports, so dozens of SQL editors don't mount at once. */
  collapsed?: boolean
  code: string
  title: string
  sql: string
  status: QueryItemStatus
  error?: string
  /** Characters the model has written so far (streaming feedback). */
  progressChars?: number
  entry?: SqlDocEntry
  /** Editable rules, one per line — what the document renders. */
  rulesText: string
}

export interface SentenceOption {
  id: string
  code: string
  name: string
  category: string | null
}

export function newQueryItem(source: QueryItem["source"], patch: Partial<QueryItem> = {}): QueryItem {
  return { id: crypto.randomUUID(), source, code: "", title: "", sql: "", status: "idle", rulesText: "", ...patch }
}

/** "RB.PS.CAP.001 - Cadastra modalidades.sql" → { code: "RB.PS.CAP.001", title: "Cadastra modalidades" }. */
export function codeAndTitleFromFileName(fileName: string): { code: string; title: string } {
  const base = fileName.replace(/\.(sql|txt|totvssql)$/i, "").trim()
  const m = base.match(/^(\S+)\s+-\s+(.+)$/)
  return m ? { code: m[1], title: m[2].trim() } : { code: base, title: "" }
}

/**
 * Reads an uploaded SQL file into one or more queries. A `.TotvsSQL` export (gzip XML) may hold
 * several sentences — each becomes its own query with the RM code and title; plain files use the
 * "CODE - Title.sql" file-name convention.
 */
export async function readSqlFile(file: File): Promise<{ code: string; title: string; sql: string }[]> {
  const sentences = await parseTotvsSqlFile(file)
  if (sentences) return sentences
  return [{ sql: await file.text(), ...codeAndTitleFromFileName(file.name) }]
}
