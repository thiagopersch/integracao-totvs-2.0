import type { RubeusLogDetail, RubeusLogRow } from "@/lib/rubeus-logs/types"

/** How a searched log relates to what is stored for the client. */
export type StoredLogStatus = "new" | "same" | "changed"

/** Filters of the stored logs (client logs page / "buscar do banco" / cleanup). */
export interface StoredLogFilter {
  /** Rubeus category ids; empty = all. */
  categoriesIds?: string[]
  type?: "error" | "info"
  /** Text searched in the description, category and person. */
  text?: string
  minDurationMs?: number
  maxDurationMs?: number
  portalIds?: number[]
  selectiveProcessIds?: number[]
  /** yyyy-MM-dd, inclusive. */
  from?: string
  to?: string
}

export type StoredLog = { row: RubeusLogRow; detail: RubeusLogDetail | null; syncedAt: string }

/** Stable JSON of a log row (key order independent) — two rows are "the same" when these match. */
export function canonicalRow(row: RubeusLogRow): string {
  const keys = Object.keys(row).sort() as (keyof RubeusLogRow)[]
  return JSON.stringify(keys.map((k) => [k, row[k] ?? null]))
}

/** Rubeus dates come as "yyyy-MM-dd HH:mm:ss" (or ISO). */
export function parseRubeusDate(value: string | null | undefined): Date | null {
  if (!value) return null
  const d = new Date(value.includes("T") ? value : value.replace(" ", "T"))
  return Number.isNaN(d.getTime()) ? null : d
}
