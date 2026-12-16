import { describe, expect, it } from "vitest"
import { computeBranchScope } from "@/lib/user-scope"
import { assertOwnerOrAdmin, branchIdScopeWhere, branchScopeWhere, ownerOrAdminWhere } from "@/lib/client-access"

describe("computeBranchScope", () => {
  it("leaves every released client unrestricted when the user has no branch links", () => {
    expect(computeBranchScope(["c1", "c2"], [])).toEqual({
      unrestrictedBranchClientIds: ["c1", "c2"],
      allowedBranchIds: [],
    })
  })

  it("restricts only the client that has a branch link", () => {
    const scope = computeBranchScope(["c1", "c2"], [{ branchId: "b1", clientId: "c1", deleted: false }])
    expect(scope.unrestrictedBranchClientIds).toEqual(["c2"])
    expect(scope.allowedBranchIds).toEqual(["b1"])
  })

  it("ignores links to clients the user cannot see", () => {
    const scope = computeBranchScope(["c1"], [{ branchId: "b9", clientId: "c9", deleted: false }])
    expect(scope.unrestrictedBranchClientIds).toEqual(["c1"])
    expect(scope.allowedBranchIds).toEqual([])
  })

  it("keeps the client restricted (sees nothing there) when its only linked branch was deleted", () => {
    const scope = computeBranchScope(["c1"], [{ branchId: "b1", clientId: "c1", deleted: true }])
    expect(scope.unrestrictedBranchClientIds).toEqual([])
    expect(scope.allowedBranchIds).toEqual([])
  })
})

describe("scope where helpers", () => {
  const ctx = { unrestrictedBranchClientIds: ["c2"], allowedBranchIds: ["b1"] }

  it("branchScopeWhere matches unrestricted clients or the allowed branches", () => {
    expect(branchScopeWhere(ctx)).toEqual({ OR: [{ clientId: { in: ["c2"] } }, { id: { in: ["b1"] } }] })
  })

  it("branchIdScopeWhere keeps rows without a branch visible", () => {
    expect(branchIdScopeWhere(ctx).OR).toContainEqual({ branchId: null })
  })

  it("ownerOrAdminWhere narrows to the creator, but not for an admin", () => {
    expect(ownerOrAdminWhere({ userId: "u1", isAdmin: false })).toEqual({ createdByUserId: "u1" })
    expect(ownerOrAdminWhere({ userId: "u1", isAdmin: false }, "userId")).toEqual({ userId: "u1" })
    expect(ownerOrAdminWhere({ userId: "u1", isAdmin: true })).toEqual({})
  })

  it("assertOwnerOrAdmin allows the owner and admins, rejects others and ownerless rows", () => {
    expect(() => assertOwnerOrAdmin({ userId: "u1", isAdmin: false }, "u1")).not.toThrow()
    expect(() => assertOwnerOrAdmin({ userId: "u1", isAdmin: false }, "u2")).toThrow()
    expect(() => assertOwnerOrAdmin({ userId: "u1", isAdmin: false }, null)).toThrow()
    expect(() => assertOwnerOrAdmin({ userId: "u1", isAdmin: true }, null)).not.toThrow()
  })
})
