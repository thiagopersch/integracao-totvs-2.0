import { hasPermission } from "@/lib/permissions"
import { toFormData } from "@/lib/mobile-form"
import type { Grant, RpcEntry } from "./define"

/** Whether a permission set passes an entry's grant. */
export function passesGrant(grant: Grant, permissions: string[]): boolean {
  if (grant === "session") return true
  if (Array.isArray(grant)) return hasPermission(permissions, grant[0], grant[1])
  return (grant as { anyOf: readonly (readonly [string, string])[] }).anyOf.some(([r, a]) =>
    hasPermission(permissions, r, a)
  )
}

/** The first permission of a grant (for the Forbidden message). */
export function grantLabel(grant: Grant): [string, string] {
  if (grant === "session") return ["session", "read"]
  if (Array.isArray(grant)) return [grant[0], grant[1]]
  const first = (grant as { anyOf: readonly (readonly [string, string])[] }).anyOf[0]
  return [first[0], first[1]]
}

const MAX_ARGS = 8

/**
 * The JSON `args` array → the entry's arguments: positions listed in `form` become FormData (the
 * object → FormData rules of toFormData), everything else is passed as parsed JSON. Returns null
 * when `args` isn't an array or is too long.
 */
export function toEntryArgs(entry: Pick<RpcEntry, "form">, args: unknown): unknown[] | null {
  if (args === undefined) args = []
  if (!Array.isArray(args) || args.length > MAX_ARGS) return null
  return args.map((arg, index) => {
    if (!entry.form?.includes(index)) return arg
    const body = arg && typeof arg === "object" && !Array.isArray(arg) ? arg : {}
    return toFormData(body as Parameters<typeof toFormData>[0])
  })
}

/** An action result `{ success: false, … }` (to be turned into 409/422 by unwrapAction). */
export function isFailedActionResult(value: unknown): value is { success: false } {
  return !!value && typeof value === "object" && (value as { success?: unknown }).success === false
}

/** JSON of a result: BigInt → number, Map/Set → arrays (Prisma counts, service maps). */
export function toJson(value: unknown): string {
  return JSON.stringify(value ?? null, (_key, v) => {
    if (typeof v === "bigint") return Number(v)
    if (v instanceof Map) return Object.fromEntries(v)
    if (v instanceof Set) return [...v]
    return v
  })
}
