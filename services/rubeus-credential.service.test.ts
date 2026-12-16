import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  count: vi.fn(),
  findFirst: vi.fn(),
  findUnique: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
}))

vi.mock("@/lib/prisma", () => ({ prisma: { rubeusCredential: mocks } }))
vi.mock("@/lib/secret-box", () => ({
  decryptSecret: (value: string) => `plain:${value}`,
  encryptUserSecret: (value: string) => `enc:${value}`,
}))

import { rubeusCredentialService, type RubeusScope } from "@/services/rubeus-credential.service"

const owner: RubeusScope = { organizationId: "o1", userId: "u1", isAdmin: false }
const admin: RubeusScope = { organizationId: "o1", userId: "u9", isAdmin: true }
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
})

describe("rubeusCredentialService scoping", () => {
  it("lists only the caller's own accounts", async () => {
    await rubeusCredentialService.list({}, owner)
    expect(mocks.findMany.mock.calls[0][0].where).toMatchObject({ organizationId: "o1", userId: "u1", deletedAt: null })
  })

  it("lets an admin list every account of the organization", async () => {
    await rubeusCredentialService.list({}, admin)
    const where = mocks.findMany.mock.calls[0][0].where
    expect(where).toMatchObject({ organizationId: "o1", deletedAt: null })
    expect(where).not.toHaveProperty("userId")
  })

  it("offers only the caller's own accounts to sign in with, admin included", async () => {
    await rubeusCredentialService.listUsable(admin)
    expect(mocks.findMany.mock.calls[0][0].where).toMatchObject({ userId: "u9", isActive: true })
  })

  it("does not find someone else's account by id", async () => {
    await expect(rubeusCredentialService.getRow("c-other", owner)).rejects.toThrow("Conta Rubeus não encontrada")
    expect(mocks.findFirst.mock.calls[0][0].where).toMatchObject({ id: "c-other", userId: "u1" })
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

  it("signs in with the password only when the owner id matches", async () => {
    mocks.findFirst.mockResolvedValueOnce({ email: "a@x.test", password: "cipher" })
    const credentials = await rubeusCredentialService.getForLogin("c1", "o1", "u1")
    expect(credentials).toEqual({ email: "a@x.test", password: "plain:cipher" })
    expect(mocks.findFirst.mock.calls[0][0].where).toMatchObject({ id: "c1", userId: "u1" })
  })

  it("refuses an account that is not the caller's", async () => {
    await expect(rubeusCredentialService.getForLogin("c1", "o1", "u2")).rejects.toThrow("não encontrada ou inativa")
  })

  it("assertUsableBy never accepts an admin viewing someone else's account", async () => {
    await expect(rubeusCredentialService.assertUsableBy("c1", admin)).rejects.toThrow()
    expect(mocks.findFirst.mock.calls[0][0].where).toMatchObject({ id: "c1", userId: "u9" })
  })

  it("only records a check for the owner when one is given", async () => {
    await rubeusCredentialService.recordCheck("c1", "o1", null, "u1")
    expect(mocks.updateMany.mock.calls[0][0].where).toMatchObject({ id: "c1", userId: "u1" })
  })
})
