import type { RequestContext } from "@/lib/tenant"
import type { ListParams } from "@/types/common"

/**
 * One RPC procedure of the mobile app (app/api/mobile/v1/rpc/[name]). Every entry names the grant
 * the route checks BEFORE running it — also for Server Actions that check it again themselves:
 * the queries/ readers take organizationId as a trusted argument and check nothing (on the web the
 * proxy gates the page), so a missing grant there would leak data. `"session"` = any signed-in user
 * (account-level procedures: own profile, own notifications).
 */
export type Grant =
  | "session"
  | readonly [resource: string, action: string]
  /** Any one of these opens it (screens shared by more than one permission). */
  | { anyOf: readonly (readonly [resource: string, action: string])[] }

export type RpcContext = RequestContext

export type RpcEntry = {
  grant: Grant
  /** Positional arguments sent as JSON objects that the action reads as FormData. */
  form?: readonly number[]
  run: (ctx: RpcContext, ...args: never[]) => Promise<unknown> | unknown
}

export type RpcModule = Record<string, RpcEntry>

/** `rpc(grant, run, { form })` — typed sugar for a registry entry. */
export function rpc<A extends unknown[]>(
  grant: Grant,
  run: (ctx: RpcContext, ...args: A) => Promise<unknown> | unknown,
  options: { form?: readonly number[] } = {}
): RpcEntry {
  return { grant, run: run as unknown as RpcEntry["run"], form: options.form }
}

const MAX_PAGE_SIZE = 50

/** A list request from the app, bounded: page ≥ 1, pageSize 1–50, sort field a plain identifier. */
export function listParams(raw: unknown): ListParams {
  const value = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {}
  const page = Math.max(1, Math.floor(Number(value.page) || 1))
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(Number(value.pageSize) || 20)))
  const search = typeof value.search === "string" && value.search.trim() ? value.search.trim() : undefined
  let sort: ListParams["sort"]
  const s = value.sort as { field?: unknown; direction?: unknown } | undefined
  if (s && typeof s.field === "string" && /^[A-Za-z_][\w.-]*$/.test(s.field)) {
    sort = { field: s.field, direction: s.direction === "asc" ? "asc" : "desc" }
  }
  let filters: ListParams["filters"]
  if (value.filters && typeof value.filters === "object") {
    filters = Object.fromEntries(
      Object.entries(value.filters as Record<string, unknown>).flatMap(([k, v]) =>
        typeof v === "string" || typeof v === "boolean" ? [[k, v]] : []
      )
    )
  }
  return { page, pageSize, search, sort, filters }
}

/** Positional string argument (ids). */
export function str(value: unknown): string {
  return typeof value === "string" ? value : ""
}

export function strList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : []
}

/** A period sent by the app ({ year, month? }) — anything else means "no period". */
export function periodArg(value: unknown): { year: number; month?: number } | null {
  if (!value || typeof value !== "object") return null
  const { year, month } = value as { year?: unknown; month?: unknown }
  if (typeof year !== "number" || !Number.isInteger(year) || year < 1900 || year > 3000) return null
  const m = typeof month === "number" && Number.isInteger(month) && month >= 1 && month <= 12 ? month : undefined
  return m ? { year, month: m } : { year }
}

/** A calendar month ({ year, month }) or undefined. */
export function monthArg(value: unknown): { year: number; month: number } | undefined {
  const period = periodArg(value)
  return period?.month ? { year: period.year, month: period.month } : undefined
}
