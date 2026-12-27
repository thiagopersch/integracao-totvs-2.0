import { beforeEach, describe, expect, it, vi } from "vitest"

const findMany = vi.fn()
vi.mock("@/lib/prisma", () => ({ prisma: { rubeusLog: { findMany: (args: unknown) => findMany(args) } } }))

const { rubeusLogStoreService } = await import("./rubeus-log-store.service")

describe("rubeusLogStoreService.list", () => {
  beforeEach(() => findMany.mockReset())

  it("asks about details only for the rows it returns", async () => {
    findMany
      .mockResolvedValueOnce([
        { rubeusLogId: 1, row: { id: 1 }, syncedAt: new Date("2026-01-02T00:00:00Z") },
        { rubeusLogId: 2, row: { id: 2 }, syncedAt: new Date("2026-01-01T00:00:00Z") },
      ])
      .mockResolvedValueOnce([{ rubeusLogId: 2 }])
    const logs = await rubeusLogStoreService.list("org", "client", {} as never, 2)
    expect(findMany.mock.calls[0][0]).toMatchObject({ take: 2 })
    expect(findMany.mock.calls[1][0].where).toMatchObject({
      organizationId: "org",
      clientId: "client",
      rubeusLogId: { in: [1, 2] },
    })
    expect(logs.map((l) => l.hasDetail)).toEqual([false, true])
  })
})
