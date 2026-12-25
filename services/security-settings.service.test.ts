import { beforeEach, describe, expect, it, vi } from "vitest"

const rows = new Map<string | null, { passwordMinLength: number }>()
vi.mock("@/lib/prisma", () => ({
  prisma: {
    organization: { findFirst: vi.fn(async () => ({ id: "first" })) },
    securitySettings: {
      findFirst: vi.fn(async ({ where }: { where: { organizationId: string | null } }) => rows.get(where.organizationId) ?? null),
    },
  },
}))
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }))

async function freshService() {
  vi.resetModules()
  return (await import("@/services/security-settings.service")).securitySettingsService
}

describe("security rules per organization", () => {
  beforeEach(() => rows.clear())

  it("uses the old platform row until the organization saves its own", async () => {
    rows.set(null, { passwordMinLength: 10 })
    rows.set("b", { passwordMinLength: 14 })
    const service = await freshService()
    expect((await service.get("a")).passwordMinLength).toBe(10)
    expect((await service.get("b")).passwordMinLength).toBe(14)
  })

  it("applies the first organization's rules when nobody is signed in", async () => {
    rows.set(null, { passwordMinLength: 10 })
    rows.set("first", { passwordMinLength: 12 })
    const service = await freshService()
    expect((await service.get()).passwordMinLength).toBe(12)
  })
})
