import { beforeEach, describe, expect, it, vi } from "vitest"

let session: () => Promise<{ permissions: string[] }>
class PasswordChangeRequiredError extends Error {}
vi.mock("@/lib/tenant", () => ({ getRequestContext: () => session(), PasswordChangeRequiredError }))

const { denyUnlessPermitted, ForbiddenError, requireAnyPermission, requirePermission } = await import("./rbac")

describe("permission guards", () => {
  beforeEach(() => {
    session = async () => ({ permissions: ["demands:read"] })
  })

  it("returns the context only with the grant", async () => {
    await expect(requirePermission("demands")).resolves.toMatchObject({ permissions: ["demands:read"] })
    await expect(requirePermission("demands", "delete")).rejects.toThrow(ForbiddenError)
  })

  it("accepts any one of several grants", async () => {
    await expect(requireAnyPermission([["contracts", "read"], ["demands", "read"]])).resolves.toBeDefined()
    await expect(requireAnyPermission([["contracts", "read"]])).rejects.toThrow(ForbiddenError)
  })

  it("answers an action with the denial instead of throwing", async () => {
    await expect(denyUnlessPermitted("demands")).resolves.toBeNull()
    await expect(denyUnlessPermitted("users", "manage")).resolves.toMatchObject({ success: false })
  })

  it("does not leak the reason of a session failure", async () => {
    session = async () => {
      throw new Error("detalhe interno")
    }
    await expect(denyUnlessPermitted("demands")).resolves.toEqual({
      success: false,
      error: "Sessão expirada. Faça login novamente.",
    })
  })
})
