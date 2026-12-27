import { describe, expect, it } from "vitest"
import {
  assertClientAllowed,
  assertOwner,
  branchIdScopeWhere,
  branchScopeWhere,
  ClientAccessDeniedError,
  hasBranchRestriction,
  ownerWhere,
} from "./client-access"

const ctx = { unrestrictedBranchClientIds: ["c1"], allowedBranchIds: ["b9"] }

describe("client access", () => {
  it("allows a released client and nothing else", () => {
    expect(() => assertClientAllowed("c1", ["c1", "c2"])).not.toThrow()
    expect(() => assertClientAllowed("c3", ["c1", "c2"])).toThrow(ClientAccessDeniedError)
  })

  it("shows nothing to a user with no released client", () => {
    expect(() => assertClientAllowed("c1", [])).toThrow(ClientAccessDeniedError)
  })

  it("limits branches to the unrestricted clients plus the released branches", () => {
    expect(branchScopeWhere(ctx)).toEqual({ OR: [{ clientId: { in: ["c1"] } }, { id: { in: ["b9"] } }] })
  })

  it("keeps rows without a branch visible", () => {
    expect(branchIdScopeWhere(ctx).OR[0]).toEqual({ branchId: null })
  })

  it("knows when some client is restricted to branches", () => {
    expect(hasBranchRestriction({ allowedClientIds: ["c1"], unrestrictedBranchClientIds: ["c1"] })).toBe(false)
    expect(hasBranchRestriction({ allowedClientIds: ["c1", "c2"], unrestrictedBranchClientIds: ["c1"] })).toBe(true)
  })

  it("lets only the creator touch an owned row, and nobody an orphan one", () => {
    expect(ownerWhere({ userId: "u1" })).toEqual({ createdByUserId: "u1" })
    expect(() => assertOwner({ userId: "u1" }, "u1")).not.toThrow()
    expect(() => assertOwner({ userId: "u1" }, "u2")).toThrow(ClientAccessDeniedError)
    expect(() => assertOwner({ userId: "u1" }, null)).toThrow(ClientAccessDeniedError)
  })
})
