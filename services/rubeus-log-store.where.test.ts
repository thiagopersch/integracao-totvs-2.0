import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/prisma", () => ({ prisma: {} }))

import { where } from "@/services/rubeus-log-store.service"

const and = (f: Parameters<typeof where>[2]) => (where("org", "client", f).AND ?? []) as unknown[]

describe("stored logs filter — type and categories", () => {
  it("Erro keeps only log_type_id 1", () => {
    expect(and({ type: "error" })).toContainEqual({ logTypeId: 1 })
  })

  it("Info keeps everything that is not an error, including a missing type", () => {
    expect(and({ type: "info" })).toContainEqual({ OR: [{ logTypeId: { not: 1 } }, { logTypeId: null }] })
  })

  it("Todos (no type) adds no type condition", () => {
    const conditions = JSON.stringify(and({}))
    expect(conditions).not.toContain("logTypeId")
  })

  it("combines the type with several categories", () => {
    const conditions = and({ type: "error", categoriesIds: ["7", "12"] })
    expect(conditions).toContainEqual({ categoriesId: { in: ["7", "12"] } })
    expect(conditions).toContainEqual({ logTypeId: 1 })
  })
})
