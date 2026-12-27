import { beforeEach, describe, expect, it, vi } from "vitest"

const prisma = {
  clientContract: { findFirst: vi.fn(), update: vi.fn(), delete: vi.fn() },
  client: { findFirst: vi.fn() },
  contractExtraHours: { findFirst: vi.fn(), create: vi.fn(), delete: vi.fn() },
}
vi.mock("@/lib/prisma", () => ({ prisma }))

const { contractService } = await import("./contract.service")

const scoped = { clientId: { in: ["c1"] }, client: { organizationId: "org1" } }

describe("contractService keeps every access inside the organization and the released clients", () => {
  beforeEach(() => vi.clearAllMocks())

  it("never creates for a client that was not released", async () => {
    await expect(contractService.create({ clientId: "c9" } as never, "org1", ["c1"])).rejects.toThrow()
    expect(prisma.client.findFirst).not.toHaveBeenCalled()
  })

  it.each([
    ["getById", () => contractService.getById("k1", "org1", ["c1"])],
    ["update", () => contractService.update("k1", {} as never, "org1", ["c1"])],
    ["delete", () => contractService.delete("k1", "org1", ["c1"])],
  ])("%s looks the row up with both scopes and writes nothing when it is outside", async (_name, run) => {
    prisma.clientContract.findFirst.mockResolvedValue(null)
    await Promise.resolve(run()).catch(() => undefined)
    expect(prisma.clientContract.findFirst.mock.calls[0][0].where).toMatchObject(scoped)
    expect(prisma.clientContract.update).not.toHaveBeenCalled()
    expect(prisma.clientContract.delete).not.toHaveBeenCalled()
  })
})
