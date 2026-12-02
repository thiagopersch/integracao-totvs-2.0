import { describe, expect, it } from "vitest"
import { createShareLinkSchema, renewShareLinkSchema, shareExchangeSchema, updateShareLinkSchema } from "@/schemas/share-link.schema"

const UUID = "7d6a0a5e-6b0b-4c58-9c5e-3b6f0d3f1a11"
const base = { name: "Acompanhamento", clientId: UUID, features: ["LOGS"], config: {}, duration: "1w" }

describe("createShareLinkSchema", () => {
  it("accepts a minimal link", () => {
    expect(createShareLinkSchema.safeParse(base).success).toBe(true)
  })

  it("requires a module, a name and a known duration", () => {
    expect(createShareLinkSchema.safeParse({ ...base, features: [] }).success).toBe(false)
    expect(createShareLinkSchema.safeParse({ ...base, name: "  " }).success).toBe(false)
    expect(createShareLinkSchema.safeParse({ ...base, duration: "2d" }).success).toBe(false)
    expect(createShareLinkSchema.safeParse({ ...base, features: ["ADMIN"] }).success).toBe(false)
  })

  it("requires a TBC when the checklist is on", () => {
    expect(createShareLinkSchema.safeParse({ ...base, features: ["CHECKLIST"] }).success).toBe(false)
    expect(createShareLinkSchema.safeParse({ ...base, features: ["CHECKLIST"], config: { tbcIds: [UUID] } }).success).toBe(true)
  })

  it("treats an empty code as no code and enforces its length", () => {
    expect(createShareLinkSchema.parse({ ...base, pin: "" }).pin).toBeUndefined()
    expect(createShareLinkSchema.safeParse({ ...base, pin: "12345" }).success).toBe(false)
    expect(createShareLinkSchema.safeParse({ ...base, pin: "123456" }).success).toBe(true)
    expect(createShareLinkSchema.safeParse({ ...base, pin: "x".repeat(33) }).success).toBe(false)
  })
})

describe("other share schemas", () => {
  it("update keeps the code unless a new one is sent", () => {
    const parsed = updateShareLinkSchema.parse({ name: "x", features: ["DOCS"], config: {} })
    expect(parsed.pin).toBeUndefined()
    expect(parsed.removePin).toBe(false)
  })

  it("renew takes only a known preset", () => {
    expect(renewShareLinkSchema.safeParse({ duration: "forever" }).success).toBe(true)
    expect(renewShareLinkSchema.safeParse({ duration: "forever!" }).success).toBe(false)
  })

  it("the exchange body is bounded", () => {
    expect(shareExchangeSchema.safeParse({ token: "x".repeat(201) }).success).toBe(false)
    expect(shareExchangeSchema.safeParse({ token: "" }).success).toBe(false)
    expect(shareExchangeSchema.safeParse({ token: "abc", pin: "x".repeat(33) }).success).toBe(false)
  })
})
