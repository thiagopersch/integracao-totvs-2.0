import { describe, expect, it } from "vitest"
import { resolveChannelBranch } from "./branch-rule"

describe("resolveChannelBranch", () => {
  it("ignores the branch for a client without branches", () => {
    expect(resolveChannelBranch({ hasBranches: false, branchId: "b1", branchBelongs: false })).toEqual({ ok: true, branchId: null })
  })
  it("requires a branch when the client has branches", () => {
    expect(resolveChannelBranch({ hasBranches: true, branchId: null, branchBelongs: false })).toMatchObject({ ok: false })
  })
  it("refuses a branch from another client or outside the user's scope", () => {
    expect(resolveChannelBranch({ hasBranches: true, branchId: "x", branchBelongs: false })).toMatchObject({ ok: false })
  })
  it("accepts a valid branch", () => {
    expect(resolveChannelBranch({ hasBranches: true, branchId: "b1", branchBelongs: true })).toEqual({ ok: true, branchId: "b1" })
  })
})
