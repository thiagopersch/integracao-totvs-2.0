import { describe, expect, it } from "vitest"
import { canOpenNavItem, findNavItemByPathname, flattenNavItems, getFirstAllowedRoute } from "@/lib/nav-items"
import { SETTINGS_TABS, visibleSettingsTabs } from "@/lib/settings-tabs"
import { DEFAULT_ROLE_PERMISSIONS } from "@/config/permissions"

/** Mirrors the gate in proxy.ts. */
function canOpen(path: string, permissions: string[]) {
  const item = findNavItemByPathname(path)
  return !item || canOpenNavItem(item, permissions)
}

describe("getFirstAllowedRoute", () => {
  const permissionSets: [string, string[]][] = [
    ["no permissions", []],
    ...flattenNavItems()
      .filter((item) => item.resource)
      .map((item): [string, string[]] => {
        const key = `${item.resource}:${item.action ?? "read"}`
        return [`only ${key}`, [key]]
      }),
    ...Object.entries(DEFAULT_ROLE_PERMISSIONS),
  ]

  // A denied page redirects here; landing on a denied one again is ERR_TOO_MANY_REDIRECTS.
  it.each(permissionSets)("always returns a route the user can open (%s)", (_name, permissions) => {
    expect(canOpen(getFirstAllowedRoute(permissions), permissions)).toBe(true)
  })

  it("falls back to the profile page without any permission", () => {
    expect(getFirstAllowedRoute([])).toBe("/profile")
  })

  it("keeps the dashboard as the landing page of the default profiles", () => {
    for (const permissions of Object.values(DEFAULT_ROLE_PERMISSIONS)) {
      expect(getFirstAllowedRoute(permissions)).toBe("/dashboard")
    }
  })
})

describe("share links and saved Rubeus accounts", () => {
  it("gates the manager screens by their own permissions", () => {
    expect(canOpen("/integrations/share-links", [])).toBe(false)
    expect(canOpen("/integrations/share-links", ["share_links:read"])).toBe(true)
    expect(canOpen("/rubeus/accounts", ["ps_docs:execute"])).toBe(false)
    expect(canOpen("/rubeus/accounts", ["rubeus_credentials:read"])).toBe(true)
  })

  it("keeps them away from the default USER profile, listing included", () => {
    expect(canOpen("/integrations/share-links", DEFAULT_ROLE_PERMISSIONS.USER)).toBe(false)
    expect(canOpen("/rubeus/accounts", DEFAULT_ROLE_PERMISSIONS.USER)).toBe(false)
    expect(DEFAULT_ROLE_PERMISSIONS.USER).not.toContain("share_links:revoke")
    expect(DEFAULT_ROLE_PERMISSIONS.USER).not.toContain("rubeus_credentials:use")
  })

  it("lets MANAGER manage links but not delete them or revoke without the grant", () => {
    expect(DEFAULT_ROLE_PERMISSIONS.MANAGER).toContain("share_links:create")
    expect(DEFAULT_ROLE_PERMISSIONS.MANAGER).not.toContain("share_links:delete")
    expect(DEFAULT_ROLE_PERMISSIONS.ADMIN).toContain("share_links:revoke")
  })

  it("public share routes are outside the sidebar gate (proxy.ts handles them)", () => {
    for (const path of ["/s", "/share/abcdefghijklmnop", "/api/share/session"]) {
      expect(findNavItemByPathname(path)).toBeUndefined()
    }
  })
})

describe("one permission per page", () => {
  it.each([
    ["/totvs/soap/favorites", "soap_favorites:read"],
    ["/totvs/soap/templates", "soap_templates:read"],
    ["/totvs/soap/endpoints", "soap_endpoints:manage"],
    ["/rubeus/logic-docs", "ps_logic_docs:execute"],
    ["/integrations/tpi", "tpi:execute"],
    ["/integrations/tpc", "tpc:execute"],
    ["/rubeus/integrator-logs", "integrator_logs:read"],
    ["/integrations/cielo", "cielo:execute"],
  ])("gates %s by %s", (path, permission) => {
    expect(canOpen(path, [])).toBe(false)
    expect(canOpen(path, [permission])).toBe(true)
    expect(DEFAULT_ROLE_PERMISSIONS.ADMIN).toContain(permission)
  })
})

describe("configurações: one permission per tab", () => {
  const keys = SETTINGS_TABS.map((tab) => `${tab.resource}:${tab.action}`)

  it.each(SETTINGS_TABS.map((tab) => [tab.value, `${tab.resource}:${tab.action}`]))(
    "tab %s opens the page and only itself with %s",
    (value, permission) => {
      expect(canOpen("/admin/settings", [permission])).toBe(true)
      expect(visibleSettingsTabs([permission]).map((tab) => tab.value)).toEqual([value])
      expect(DEFAULT_ROLE_PERMISSIONS.ADMIN).toContain(permission)
    }
  )

  it("is closed without any tab permission", () => {
    expect(canOpen("/admin/settings", ["users:read"])).toBe(false)
  })

  it("gives the default USER profile only the audit tab", () => {
    expect(visibleSettingsTabs(DEFAULT_ROLE_PERMISSIONS.USER).map((tab) => tab.value)).toEqual(["audit"])
    expect(DEFAULT_ROLE_PERMISSIONS.USER.filter((key) => keys.includes(key))).toEqual(["activity_logs:read"])
  })
})
