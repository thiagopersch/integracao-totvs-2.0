import { PERMISSIONS, RESOURCE_LABELS } from "@/config/permissions"

/** Permission keys (`resource:action`) as "screen → actions" lines, in the menu order of the registry. */
export function summarizePermissions(keys: Iterable<string>): { resource: string; label: string; actions: string[] }[] {
  const owned = new Set(keys)
  const byResource = new Map<string, string[]>()
  for (const p of PERMISSIONS) {
    if (!owned.has(`${p.resource}:${p.action}`)) continue
    byResource.set(p.resource, [...(byResource.get(p.resource) ?? []), p.name])
  }
  return [...byResource].map(([resource, actions]) => ({ resource, label: RESOURCE_LABELS[resource] ?? resource, actions }))
}

/** What one side has and the other doesn't. */
export function comparePermissions(left: string[], right: string[]) {
  const a = new Set(left)
  const b = new Set(right)
  return {
    onlyLeft: summarizePermissions(left.filter((k) => !b.has(k))),
    onlyRight: summarizePermissions(right.filter((k) => !a.has(k))),
    shared: left.filter((k) => b.has(k)).length,
  }
}
