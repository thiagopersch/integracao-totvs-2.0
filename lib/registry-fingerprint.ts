/**
 * Cheap "has anything changed?" signature of the registries the demand form lists (clients, analysts,
 * branches, requesters, departments, demand types, tags). Each one is `count:lastUpdateMs[:link counts]`
 * over LIVE rows only, computed the same way from the cached option lists (`fingerprintFromRows`) and
 * from the database (services/registry-fingerprint.service.ts) — a mismatch means the cache is behind.
 * Pure, so the page, the route and the tests share the formula.
 */

export const REGISTRY_KEYS = ["clients", "analysts", "branches", "requesters", "departments", "demandTypes", "tags", "roles", "contracts"] as const
export type RegistryKey = (typeof REGISTRY_KEYS)[number]
export type RegistryFingerprint = Record<RegistryKey, string>

type Dated = { updatedAt?: Date | string | null }

const lastUpdate = (rows: Dated[]) => rows.reduce((max, r) => Math.max(max, r.updatedAt ? new Date(r.updatedAt).getTime() : 0), 0)
const sum = <T>(rows: T[], size: (row: T) => number) => rows.reduce((total, r) => total + size(r), 0)

export function signature(count: number, lastUpdateMs: number, ...links: number[]): string {
  return [count, lastUpdateMs, ...links].join(":")
}

/** The option lists as the cache holds them (whole organization, unscoped). */
export function fingerprintFromRows(rows: {
  clients: Dated[]
  analysts: Dated[]
  branches: Dated[]
  requesters: (Dated & { clientIds: string[]; branches: unknown[]; departmentIds: string[] })[]
  departments: (Dated & { clientIds: string[]; requesterIds: string[]; branches: unknown[] })[]
  demandTypes: Dated[]
  tags: Dated[]
}): RegistryFingerprint {
  return {
    clients: signature(rows.clients.length, lastUpdate(rows.clients)),
    analysts: signature(rows.analysts.length, lastUpdate(rows.analysts)),
    branches: signature(rows.branches.length, lastUpdate(rows.branches)),
    requesters: signature(
      rows.requesters.length,
      lastUpdate(rows.requesters),
      sum(rows.requesters, (r) => r.clientIds.length),
      sum(rows.requesters, (r) => r.branches.length),
      sum(rows.requesters, (r) => r.departmentIds.length)
    ),
    departments: signature(
      rows.departments.length,
      lastUpdate(rows.departments),
      sum(rows.departments, (d) => d.clientIds.length),
      sum(rows.departments, (d) => d.requesterIds.length),
      sum(rows.departments, (d) => d.branches.length)
    ),
    demandTypes: signature(rows.demandTypes.length, lastUpdate(rows.demandTypes)),
    tags: signature(rows.tags.length, lastUpdate(rows.tags)),
    // Not part of the demand form: only the screens of their own check these (see getCachedEntitySignature).
    roles: "",
    contracts: "",
  }
}

/** Registries whose signature differs (only `keys`, when given). */
export function changedRegistries(
  cached: Partial<RegistryFingerprint>,
  current: Partial<RegistryFingerprint>,
  keys: readonly RegistryKey[] = REGISTRY_KEYS
): RegistryKey[] {
  return keys.filter((key) => cached[key] !== current[key])
}

/** Registry keys out of a comma-separated query value (unknown names are dropped). */
export function parseKeys(raw: string | null): RegistryKey[] {
  const wanted = (raw ?? "").split(",").map((k) => k.trim())
  const keys = REGISTRY_KEYS.filter((key) => wanted.includes(key))
  return keys.length ? keys : [...REGISTRY_KEYS]
}

/**
 * Cache tags to expire for the changed registries. Requesters and departments are read together by the
 * Cliente → Setores → Solicitantes cascade (each carries the other's ids), so either one expires both.
 */
export function tagsForChanged(changed: RegistryKey[]): string[] {
  const tags = new Set<string>()
  for (const key of changed) {
    if (key === "requesters" || key === "departments") {
      tags.add("requesters")
      tags.add("departments")
    } else {
      tags.add(key)
    }
  }
  return [...tags]
}

/** Parses the client-sent signature (JSON in a query param); anything unexpected counts as "unknown". */
export function parseFingerprint(raw: string | null): Partial<RegistryFingerprint> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    return Object.fromEntries(REGISTRY_KEYS.filter((k) => typeof parsed[k] === "string").map((k) => [k, parsed[k] as string]))
  } catch {
    return {}
  }
}
