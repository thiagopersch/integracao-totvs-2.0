import { beforeEach, describe, expect, it, vi } from "vitest"

const count = vi.fn()
vi.mock("@/lib/prisma", () => ({ prisma: { branch: { count: (args: unknown) => count(args) } } }))

const { assertBranchIdsInScope, assertClientIdsInScope, hiddenBranchIds, hiddenClientIds, linkedScopeWhere } =
  await import("./registry-scope")

const scope = { allowedClientIds: ["c1", "c2"], unrestrictedBranchClientIds: ["c1"], allowedBranchIds: ["b2"] }

describe("registry scope", () => {
  beforeEach(() => count.mockReset())

  it("requires a link to a released client", () => {
    const where = linkedScopeWhere(scope, "requesterClients", "requesterBranches")
    expect(where.AND[0]).toEqual({ requesterClients: { some: { clientId: { in: ["c1", "c2"] } } } })
  })

  it("refuses any client outside the scope", () => {
    expect(() => assertClientIdsInScope(["c1"], scope)).not.toThrow()
    expect(() => assertClientIdsInScope(["c1", "c9"], scope)).toThrow()
  })

  it("refuses a branch the database does not return for the user", async () => {
    count.mockResolvedValue(1)
    await expect(assertBranchIdsInScope(["b1", "b9"], scope)).rejects.toThrow()
    expect(count.mock.calls[0][0].where.clientId).toEqual({ in: ["c1", "c2"] })
  })

  it("counts a repeated branch once and skips the query for none", async () => {
    count.mockResolvedValue(1)
    await expect(assertBranchIdsInScope(["b2", "b2"], scope)).resolves.toBeUndefined()
    await assertBranchIdsInScope([], scope)
    expect(count).toHaveBeenCalledTimes(1)
  })

  it("preserves the links the editor cannot see", () => {
    expect(hiddenClientIds(["c1", "c9"], scope)).toEqual(["c9"])
    expect(
      hiddenBranchIds(
        [
          { branchId: "b1", clientId: "c1" },
          { branchId: "b2", clientId: "c2" },
          { branchId: "b3", clientId: "c2" },
          { branchId: "b4", clientId: "c9" },
        ],
        scope
      )
    ).toEqual(["b3", "b4"])
  })
})
