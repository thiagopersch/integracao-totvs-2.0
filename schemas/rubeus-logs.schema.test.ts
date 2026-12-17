import { describe, expect, it } from "vitest"
import { logFilterSchema } from "@/schemas/rubeus-logs.schema"

const credentials = { branch: "xwf", clientId: "1", session: "s", xsrf: "x" }

describe("logFilterSchema", () => {
  it("requires at least one portal", () => {
    expect(logFilterSchema.safeParse({ credentials, type: "all" }).success).toBe(false)
    expect(logFilterSchema.safeParse({ credentials, type: "all", portalIds: [], processos: ["5757:10"] }).success).toBe(
      false
    )
  })

  it("accepts portals without any selective process", () => {
    const parsed = logFilterSchema.safeParse({ credentials, type: "error", portalIds: ["5757", 4997] })
    expect(parsed.success && [parsed.data.portalIds, parsed.data.processos]).toEqual([[5757, 4997], []])
  })

  it("keeps the category ids, and defaults to every category", () => {
    const base = { credentials, type: "error" as const, portalIds: [1] }
    const all = logFilterSchema.safeParse(base)
    const some = logFilterSchema.safeParse({ ...base, categoriesIds: ["7", " 12 "] })
    expect(all.success && all.data.categoriesIds).toEqual([])
    expect(some.success && some.data.categoriesIds).toEqual(["7", "12"])
  })

  it("refuses a process without its portal", () => {
    expect(logFilterSchema.safeParse({ credentials, type: "error", portalIds: [1], processos: ["10"] }).success).toBe(
      false
    )
  })

  it("still needs both ends of the period", () => {
    expect(logFilterSchema.safeParse({ credentials, type: "error", portalIds: [1], from: "2026-12-01" }).success).toBe(
      false
    )
  })
})
