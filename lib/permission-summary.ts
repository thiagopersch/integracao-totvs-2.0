import { PERMISSIONS, RESOURCE_LABELS } from "@/config/permissions"
import { placementOf } from "@/lib/permission-catalog"
import { permissionRisk } from "@/lib/permission-risk"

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

export type AccessPage = { page: string; actions: { name: string; risk: string | null }[] }
export type AccessModule = { module: string; subgroups: { subgroup: string; pages: AccessPage[] }[] }

/** What a set of permissions opens, grouped like the menu: module → subgroup → page. */
export function accessByModule(keys: Iterable<string>): AccessModule[] {
  const owned = new Set(keys)
  const rows = PERMISSIONS.filter((p) => owned.has(`${p.resource}:${p.action}`))
    .map((p) => ({ ...p, placement: placementOf(p.resource, RESOURCE_LABELS[p.resource] ?? p.resource) }))
    .sort((a, b) => a.placement.order - b.placement.order)

  const modules = new Map<string, Map<string, Map<string, AccessPage>>>()
  for (const { resource, action, name, placement } of rows) {
    const subgroups = modules.get(placement.module) ?? new Map<string, Map<string, AccessPage>>()
    modules.set(placement.module, subgroups)
    const key = placement.subgroup ?? "Geral"
    const pages = subgroups.get(key) ?? new Map<string, AccessPage>()
    subgroups.set(key, pages)
    const page = pages.get(placement.page) ?? { page: placement.page, actions: [] }
    pages.set(placement.page, page)
    page.actions.push({ name, risk: permissionRisk(resource, action) })
  }
  return [...modules].map(([module, subgroups]) => ({
    module,
    subgroups: [...subgroups].map(([subgroup, pages]) => ({ subgroup, pages: [...pages.values()] })),
  }))
}
