import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  count: vi.fn(),
  findFirst: vi.fn(),
  findUnique: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
  grants: vi.fn(),
  users: vi.fn(),
}))

vi.mock("@/lib/prisma", () => ({
  prisma: { rubeusCredential: mocks, recordAccess: { findMany: mocks.grants }, user: { findMany: mocks.users } },
}))
vi.mock("@/lib/secret-box", () => ({
  decryptSecret: (value: string) => `plain:${value}`,
  encryptUserSecret: (value: string) => `enc:${value}`,
}))

import { rubeusCredentialService, type RubeusScope } from "@/services/rubeus-credential.service"

const owner: RubeusScope = { organizationId: "o1", userId: "u1", role: "USER" }
const admin: RubeusScope = { organizationId: "o1", userId: "u9", role: "ADMIN" }
const view = {
  id: "c1",
  name: "Conta",
  email: "a@x.test",
  isActive: true,
  lastCheckedAt: null,
  lastError: null,
  createdAt: new Date(),
  updatedAt: new Date(),
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.findMany.mockResolvedValue([])
  mocks.count.mockResolvedValue(0)
  mocks.findFirst.mockResolvedValue(null)
  mocks.grants.mockResolvedValue([])
  mocks.users.mockResolvedValue([])
})

const ownOnly = { AND: [{ OR: [{ userId: "u1" }] }] }

describe("rubeusCredentialService scoping", () => {
  it("lists only the caller's own accounts", async () => {
    await rubeusCredentialService.list({}, owner)
    expect(mocks.findMany.mock.calls[0][0].where).toMatchObject({ organizationId: "o1", deletedAt: null, ...ownOnly })
  })

  it("also lists the accounts released to the caller", async () => {
    mocks.grants.mockResolvedValueOnce([{ recordId: "c-shared" }])
    await rubeusCredentialService.list({}, owner)
    expect(mocks.findMany.mock.calls[0][0].where).toMatchObject({
      AND: [{ OR: [{ userId: "u1" }, { id: { in: ["c-shared"] } }] }],
    })
  })

  it("an admin lists every account of the organization, with who each one belongs to", async () => {
    mocks.findMany.mockResolvedValueOnce([{ ...view, userId: "u1" }])
    mocks.grants.mockResolvedValueOnce([{ recordId: "c1", userId: "u2" }])
    mocks.users.mockResolvedValueOnce([
      { id: "u1", name: "Ana" },
      { id: "u2", name: "Bia" },
    ])
    const result = await rubeusCredentialService.list({}, admin)
    const where = mocks.findMany.mock.calls[0][0].where
    expect(where).toMatchObject({ organizationId: "o1", deletedAt: null })
    expect(where.AND).toBeUndefined()
    expect(where.userId).toBeUndefined()
    expect(result.data[0].users).toEqual([
      { id: "u1", name: "Ana", owner: true },
      { id: "u2", name: "Bia", owner: false },
    ])
    expect(result.data[0]).not.toHaveProperty("userId")
  })

  it("offers the caller's own accounts to sign in with, admin included", async () => {
    await rubeusCredentialService.listUsable(admin)
    expect(mocks.findMany.mock.calls[0][0].where).toMatchObject({ AND: [{ OR: [{ userId: "u9" }] }], isActive: true })
  })

  it("does not find someone else's account by id", async () => {
    await expect(rubeusCredentialService.getRow("c-other", owner)).rejects.toThrow("Conta Rubeus não encontrada")
    expect(mocks.findFirst.mock.calls[0][0].where).toMatchObject({ id: "c-other", ...ownOnly })
  })

  it("links a new account to whoever saves it", async () => {
    mocks.create.mockResolvedValue(view)
    await rubeusCredentialService.create(
      { name: "Conta", email: "a@x.test", password: "segredo", isActive: true },
      owner
    )
    expect(mocks.create.mock.calls[0][0].data).toMatchObject({
      organizationId: "o1",
      userId: "u1",
      password: "enc:segredo",
    })
  })

  it("checks e-mail uniqueness per owner, not per organization", async () => {
    mocks.findFirst.mockResolvedValueOnce({ id: "dup" })
    await expect(
      rubeusCredentialService.create({ name: "Conta", email: "a@x.test", password: "segredo", isActive: true }, owner)
    ).rejects.toThrow("Você já tem")
    expect(mocks.findFirst.mock.calls[0][0].where).toMatchObject({ userId: "u1" })
  })

  it("signs in with the password only for the owner or a user it was released to", async () => {
    mocks.findFirst.mockResolvedValueOnce({ email: "a@x.test", password: "cipher" })
    const credentials = await rubeusCredentialService.getForLogin("c1", "o1", "u1")
    expect(credentials).toEqual({ email: "a@x.test", password: "plain:cipher" })
    expect(mocks.findFirst.mock.calls[0][0].where).toMatchObject({ id: "c1", ...ownOnly })
  })

  it("lets a user the account was released to sign in with it", async () => {
    mocks.grants.mockResolvedValueOnce([{ recordId: "c1" }])
    mocks.findFirst.mockResolvedValueOnce({ email: "a@x.test", password: "cipher" })
    await rubeusCredentialService.getForLogin("c1", "o1", "u2")
    expect(mocks.findFirst.mock.calls[0][0].where).toMatchObject({
      id: "c1",
      AND: [{ OR: [{ userId: "u2" }, { id: { in: ["c1"] } }] }],
    })
  })

  it("refuses an account that is not the caller's", async () => {
    await expect(rubeusCredentialService.getForLogin("c1", "o1", "u2")).rejects.toThrow("não encontrada ou inativa")
  })

  it("assertUsableBy never accepts an admin merely viewing someone else's account", async () => {
    await expect(rubeusCredentialService.assertUsableBy("c1", admin)).rejects.toThrow()
    expect(mocks.findFirst.mock.calls[0][0].where).toMatchObject({ id: "c1", AND: [{ OR: [{ userId: "u9" }] }] })
  })

  it("only records a check for a user who may use the account when one is given", async () => {
    await rubeusCredentialService.recordCheck("c1", "o1", null, "u1")
    expect(mocks.updateMany.mock.calls[0][0].where).toMatchObject({ id: "c1", ...ownOnly })
  })
})
