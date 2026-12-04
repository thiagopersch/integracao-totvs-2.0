import { describe, expect, it } from "vitest"
import { logFilterSchema } from "@/schemas/rubeus-logs.schema"

const credentials = { branch: "xwf", clientId: "1", session: "s", xsrf: "x" }

describe("logFilterSchema", () => {
  it("requires the portal and the selective process", () => {
    expect(logFilterSchema.safeParse({ credentials, type: "all" }).success).toBe(false)
    expect(logFilterSchema.safeParse({ credentials, type: "all", portalId: "5757" }).success).toBe(false)
    expect(logFilterSchema.safeParse({ credentials, type: "all", selectiveProcessId: "10" }).success).toBe(false)
  })

  it("converts both ids to numbers", () => {
    const parsed = logFilterSchema.safeParse({ credentials, type: "error", portalId: "5757", selectiveProcessId: "10" })
    expect(parsed.success && [parsed.data.portalId, parsed.data.selectiveProcessId]).toEqual([5757, 10])
  })

  it("still needs both ends of the period", () => {
    expect(logFilterSchema.safeParse({ credentials, type: "error", portalId: 1, selectiveProcessId: 2, from: "2026-12-01" }).success).toBe(false)
  })
})
