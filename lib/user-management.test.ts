import { beforeEach, describe, expect, it, vi } from "vitest"

const prismaMock = vi.hoisted(() => ({
  user: { findMany: vi.fn(), findUnique: vi.fn() },
  userClient: { findMany: vi.fn() },
}))
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }))

import { denyPeerPasswordReset, denySelfClientWidening, denyUserManagement } from "./user-management"

beforeEach(() => {
  vi.resetAllMocks()
})

describe("denySelfClientWidening", () => {
  const owned = [{ clientId: "a" }, { clientId: "b" }]

  it("blocks a non-admin from adding a client to their own access", async () => {
    prismaMock.userClient.findMany.mockResolvedValue(owned)
    const result = await denySelfClientWidening("MANAGER", "me", "me", ["a", "b", "c"])
    expect(result?.success).toBe(false)
  })

  it("allows re-sending the same list or reducing it", async () => {
    prismaMock.userClient.findMany.mockResolvedValue(owned)
    expect(await denySelfClientWidening("MANAGER", "me", "me", ["a", "b"])).toBeNull()
    expect(await denySelfClientWidening("MANAGER", "me", "me", ["a"])).toBeNull()
    expect(await denySelfClientWidening("MANAGER", "me", "me", [])).toBeNull()
  })

  it("does not restrict releasing any client to OTHER users (documented behaviour)", async () => {
    expect(await denySelfClientWidening("MANAGER", "me", "someone-else", ["x", "y", "z"])).toBeNull()
    expect(prismaMock.userClient.findMany).not.toHaveBeenCalled()
  })

  it("ignores calls that do not touch client access, and admins", async () => {
    expect(await denySelfClientWidening("MANAGER", "me", "me", undefined)).toBeNull()
    expect(await denySelfClientWidening("ADMIN", "me", "me", ["anything"])).toBeNull()
    expect(prismaMock.userClient.findMany).not.toHaveBeenCalled()
  })
})

describe("denyPeerPasswordReset", () => {
  it("blocks a MANAGER from resetting another MANAGER or an ADMIN", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ role: "MANAGER" })
    expect((await denyPeerPasswordReset("MANAGER", "me", "other"))?.success).toBe(false)
    prismaMock.user.findUnique.mockResolvedValue({ role: "ADMIN" })
    expect((await denyPeerPasswordReset("MANAGER", "me", "other"))?.success).toBe(false)
  })

  it("allows a MANAGER to reset a USER, an ADMIN to reset anyone, and anyone to reset themself", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ role: "USER" })
    expect(await denyPeerPasswordReset("MANAGER", "me", "other")).toBeNull()
    prismaMock.user.findUnique.mockResolvedValue({ role: "ADMIN" })
    expect(await denyPeerPasswordReset("ADMIN", "me", "other")).toBeNull()
    expect(await denyPeerPasswordReset("MANAGER", "me", "me")).toBeNull()
  })

  it("a plain USER cannot reset anyone else", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ role: "USER" })
    expect((await denyPeerPasswordReset("USER", "me", "other"))?.success).toBe(false)
  })
})

describe("denyUserManagement (existing hierarchy rule, unchanged)", () => {
  it("still blocks assigning a profile above the caller's", async () => {
    expect((await denyUserManagement("MANAGER", [], "ADMIN"))?.success).toBe(false)
    expect(await denyUserManagement("MANAGER", [], "USER")).toBeNull()
  })
})
