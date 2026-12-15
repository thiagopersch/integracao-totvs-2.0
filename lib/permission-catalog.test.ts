import { describe, expect, it } from "vitest"
import { PERMISSIONS, RESOURCE_LABELS } from "@/config/permissions"
import { flattenNavItems } from "@/lib/nav-items"
import {
  placedResources,
  placementOf,
  presetPermissionKeys,
  RESOURCE_PAGE,
  ROLE_PRESETS,
  TRANSVERSAL_MODULE,
} from "@/lib/permission-catalog"
import { SETTINGS_TABS } from "@/lib/settings-tabs"

const keys = new Set(PERMISSIONS.map((p) => `${p.resource}:${p.action}`))
const resources = [...new Set(PERMISSIONS.map((p) => p.resource))]

describe("permission catalog follows the sidebar", () => {
  it("only lists permissions the catalog defines (a typo in nav-items would lock a page for everyone)", () => {
    for (const item of flattenNavItems()) {
      if (item.anyOf) {
        for (const p of item.anyOf)
          expect(keys, `${item.href} ${p.resource}:${p.action}`).toContain(`${p.resource}:${p.action}`)
      } else if (item.resource) {
        const key = `${item.resource}:${item.action ?? "read"}`
        expect(keys, `${item.href} ${key}`).toContain(key)
      }
    }
  })

  it("gives every page its own permission (no key opens two pages)", () => {
    const seen = new Map<string, string>()
    for (const item of flattenNavItems()) {
      if (item.anyOf || !item.resource) continue
      const key = `${item.resource}:${item.action ?? "read"}`
      expect(seen.get(key), `${key} is shared by ${seen.get(key)} and ${item.href}`).toBeUndefined()
      seen.set(key, item.href)
    }
  })

  it("places every resource in a sidebar module, except the deliberate transversal ones", () => {
    const transversal = resources.filter((r) => placementOf(r, RESOURCE_LABELS[r] ?? r).module === TRANSVERSAL_MODULE)
    // Adding a permission with no page must be a conscious choice: extend this list or `RESOURCE_PAGE`.
    expect(transversal.sort()).toEqual(["deletion_logs", "integrations", "notifications", "reports"])
  })

  it("points RESOURCE_PAGE only to pages that exist in the sidebar", () => {
    const hrefs = new Set(flattenNavItems().map((i) => i.href))
    for (const [resource, href] of Object.entries(RESOURCE_PAGE)) {
      expect(hrefs, `${resource} → ${href}`).toContain(href)
      expect(resources).toContain(resource)
    }
  })

  it("lists each settings tab as its own page of Administração", () => {
    for (const tab of SETTINGS_TABS) {
      const placement = placementOf(tab.resource, tab.label)
      expect(placement.module).toBe("Administração")
      expect(placement.href).toBe(`/admin/settings?tab=${tab.value}`)
    }
  })

  it("keeps related permissions on their page", () => {
    expect(placementOf("backups", "").page).toBe(placementOf("filters", "").page)
    expect(placementOf("client_dashboard", "").page).toBe(placementOf("clients", "").page)
    expect(placementOf("tpc", "").page).not.toBe(placementOf("tpi", "").page)
    expect(placementOf("integrator_logs", "").page).not.toBe(placementOf("ps_log_analysis", "").page)
  })

  it("builds each role preset from existing permissions of its slice of the sidebar", () => {
    for (const preset of ROLE_PRESETS) {
      const presetKeys = presetPermissionKeys(preset, PERMISSIONS, RESOURCE_LABELS)
      expect(presetKeys.length, preset.name).toBeGreaterThan(0)
      for (const key of presetKeys) expect(keys, `${preset.name} → ${key}`).toContain(key)
    }
  })

  it("keeps read presets read-only and splits the shared pages (TPC/TPI, Integrador/logs)", () => {
    const readOnly = presetPermissionKeys(
      ROLE_PRESETS.find((p) => p.name === "Cadastros – Leitura")!,
      PERMISSIONS,
      RESOURCE_LABELS
    )
    expect(readOnly).toContain("clients:read")
    expect(readOnly).not.toContain("clients:update")
    const analysis = presetPermissionKeys(
      ROLE_PRESETS.find((p) => p.name === "Rubeus – Análise")!,
      PERMISSIONS,
      RESOURCE_LABELS
    )
    expect(analysis).toContain("ps_log_analysis:execute")
    expect(analysis).toContain("integrator_logs:read")
    expect(analysis).not.toContain("tpc:execute")
  })

  it("does not place resources the catalog doesn't know", () => {
    for (const resource of placedResources()) expect(resources, resource).toContain(resource)
  })
})
