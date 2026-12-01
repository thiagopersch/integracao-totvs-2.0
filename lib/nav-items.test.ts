import { describe, expect, it } from "vitest";
import { findNavItemByPathname, flattenNavItems, getFirstAllowedRoute } from "@/lib/nav-items";
import { hasPermission } from "@/lib/permissions";
import { DEFAULT_ROLE_PERMISSIONS } from "@/config/permissions";

/** Mirrors the gate in proxy.ts. */
function canOpen(path: string, permissions: string[]) {
  const item = findNavItemByPathname(path);
  return !item?.resource || hasPermission(permissions, item.resource, item.action || "read");
}

describe("getFirstAllowedRoute", () => {
  const permissionSets: [string, string[]][] = [
    ["no permissions", []],
    ...flattenNavItems()
      .filter((item) => item.resource)
      .map((item): [string, string[]] => {
        const key = `${item.resource}:${item.action ?? "read"}`;
        return [`only ${key}`, [key]];
      }),
    ...Object.entries(DEFAULT_ROLE_PERMISSIONS),
  ];

  // A denied page redirects here; landing on a denied one again is ERR_TOO_MANY_REDIRECTS.
  it.each(permissionSets)("always returns a route the user can open (%s)", (_name, permissions) => {
    expect(canOpen(getFirstAllowedRoute(permissions), permissions)).toBe(true);
  });

  it("falls back to the profile page without any permission", () => {
    expect(getFirstAllowedRoute([])).toBe("/profile");
  });

  it("keeps the dashboard as the landing page of the default profiles", () => {
    for (const permissions of Object.values(DEFAULT_ROLE_PERMISSIONS)) {
      expect(getFirstAllowedRoute(permissions)).toBe("/dashboard");
    }
  });
});
