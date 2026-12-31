import { appLocalToInstant } from "@/lib/app-time"
import type { RubeusLogRow } from "@/lib/rubeus-logs/types"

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

/** `hasDetail`: the content is encrypted and loaded one log at a time. */
export type StoredLog = { row: RubeusLogRow; crmKey?: string
  hasDetail: boolean; syncedAt: string }

/** Stable JSON of a log row (key order independent) — two rows are "the same" when these match. */
export function canonicalRow(row: RubeusLogRow): string {
  const keys = Object.keys(row).sort() as (keyof RubeusLogRow)[]
  return JSON.stringify(keys.map((k) => [k, row[k] ?? null]))
}

/** Rubeus dates come as local time "yyyy-MM-dd HH:mm:ss" (the app's zone), or ISO with a zone. */
export function parseRubeusDate(value: string | null | undefined): Date | null {
  if (!value) return null
  const local = appLocalToInstant(value)
  if (local) return local
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}
