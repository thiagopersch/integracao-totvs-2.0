import { describe, expect, it } from "vitest"
import { logFilterSchema } from "@/schemas/rubeus-logs.schema"

const credentials = { branch: "xwf", clientId: "1", session: "s", xsrf: "x" }

describe("logFilterSchema", () => {
  it("accepts a search with only the type (portal, period and process are optional)", () => {
    expect(logFilterSchema.safeParse({ credentials, type: "all" }).success).toBe(true)
  })

  it("keeps the portal when given", () => {
    const parsed = logFilterSchema.safeParse({ credentials, type: "error", portalId: "5757" })
    expect(parsed.success && parsed.data.portalId).toBe(5757)
  })

  it("still needs both ends of the period", () => {
    expect(logFilterSchema.safeParse({ credentials, type: "error", from: "2026-12-01" }).success).toBe(false)
  })
})
