import { beforeEach, describe, expect, it, vi } from "vitest"

const db = vi.hoisted(() => ({
  updateMany: vi.fn(),
  findFirst: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
}))
const publishJSON = vi.hoisted(() => vi.fn())

vi.mock("@/lib/prisma", () => ({ prisma: { backgroundJob: db } }))
vi.mock("@upstash/qstash", () => ({
  Client: class {
    publishJSON = publishJSON
  },
}))

describe("enqueue", () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.resetModules()
    vi.stubEnv("QSTASH_TOKEN", "test-token")
    db.create.mockResolvedValue({ id: "job-1" })
  })

  const run = async () => {
    const { enqueue } = await import("@/lib/jobs")
    return enqueue("backup.filter", { filterId: "f1" }, { organizationId: "o1", dedupeId: "backup:f1:1" })
  }

  it("expira jobs abandonados antes de procurar duplicados", async () => {
    await run()

    expect(db.updateMany.mock.invocationCallOrder[0]).toBeLessThan(db.findFirst.mock.invocationCallOrder[0])
    expect(db.updateMany.mock.calls[0][0].where.dedupeId).toBe("backup:f1:1")
    expect(db.updateMany.mock.calls[0][0].data.status).toBe("FAILED")
  })

  it("marca o job como FAILED quando a publicação no QStash falha", async () => {
    publishJSON.mockRejectedValue(new Error("quota"))

    await expect(run()).rejects.toThrow("quota")
    expect(db.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "job-1" }, data: expect.objectContaining({ status: "FAILED", error: "quota" }) })
    )
  })
})
