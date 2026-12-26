import { beforeEach, describe, expect, it, vi } from "vitest"

const prismaMock = vi.hoisted(() => ({
  user: { findMany: vi.fn(), findUnique: vi.fn() },
  userClient: { findMany: vi.fn() },
  userRole: { findMany: vi.fn() },
  rolePermission: { findMany: vi.fn() },
}))
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }))
vi.mock("@/lib/tenant", () => ({ getRequestContext: async () => ({ userId: "me" }) }))

import {
  denyPeerPasswordReset,
  denyRoleEscalation,
  denySelfClientWidening,
  denyUserManagement,
  permissionsBeyond,
} from "./user-management"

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

describe("denyRoleEscalation", () => {
  const grant = (resource: string, action: string) => ({ permission: { resource, action } })

  it("tells which permissions the caller lacks", () => {
    expect(permissionsBeyond(["a:read", "b:read", "b:read"], ["a:read"])).toEqual(["b:read"])
    expect(permissionsBeyond(["a:read"], ["a:read", "b:read"])).toEqual([])
  })

  it("lets an admin assign any role, without looking anything up", async () => {
    expect(await denyRoleEscalation("ADMIN", [], ["r1"], "org")).toBeNull()
    expect(prismaMock.rolePermission.findMany).not.toHaveBeenCalled()
  })

  it("blocks a non-admin from adding a role that holds permissions they lack", async () => {
    prismaMock.userRole.findMany.mockResolvedValue([])
    prismaMock.rolePermission.findMany.mockResolvedValue([grant("clients", "read"), grant("users", "delete")])
    const result = await denyRoleEscalation("MANAGER", ["clients:read"], ["r1"], "org", "target")
    expect(result?.success).toBe(false)
  })

  it("allows a role made only of permissions the caller holds", async () => {
    prismaMock.userRole.findMany.mockResolvedValue([])
    prismaMock.rolePermission.findMany.mockResolvedValue([grant("clients", "read")])
    expect(await denyRoleEscalation("MANAGER", ["clients:read", "clients:update"], ["r1"], "org", "target")).toBeNull()
  })

  it("keeps roles the target already holds, even beyond the caller", async () => {
    prismaMock.userRole.findMany.mockResolvedValue([{ roleId: "r1" }])
    expect(await denyRoleEscalation("MANAGER", [], ["r1"], "org", "target")).toBeNull()
    expect(prismaMock.rolePermission.findMany).not.toHaveBeenCalled()
  })

  it("does nothing when the form did not send roles", async () => {
    expect(await denyRoleEscalation("MANAGER", [], undefined, "org")).toBeNull()
    expect(await denyRoleEscalation("MANAGER", [], [], "org")).toBeNull()
  })
})

describe("denyUserManagement (existing hierarchy rule, unchanged)", () => {
  it("still blocks assigning a profile above the caller's", async () => {
    expect((await denyUserManagement("MANAGER", [], "ADMIN"))?.success).toBe(false)
    expect(await denyUserManagement("MANAGER", [], "USER")).toBeNull()
  })
})

describe("conta do administrador geral", () => {
  it("só o próprio a altera, nem um admin da organização", async () => {
    prismaMock.user.findMany.mockResolvedValue([{ id: "geral" }])
    expect((await denyUserManagement("SUPER_ADMIN", ["geral"]))?.success).toBe(false)
    prismaMock.user.findMany.mockResolvedValue([{ id: "me" }])
    expect(await denyUserManagement("ADMIN", ["me"])).toBeNull()
  })
})
