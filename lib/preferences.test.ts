import { describe, expect, it } from "vitest"
import { preferenceSchema, screenPath } from "@/lib/preferences"

describe("preferences", () => {
  it("accepts only known keys", () => {
    expect(preferenceSchema("table:/registry/clients")).not.toBeNull()
    expect(preferenceSchema("views:/operations/demands")).not.toBeNull()
    expect(preferenceSchema("home")).not.toBeNull()
    expect(preferenceSchema("role")).toBeNull()
    expect(preferenceSchema("__proto__")).toBeNull()
  })

  it("never accepts an external address as home or favorite", () => {
    expect(preferenceSchema("home")!.safeParse("//evil.example").success).toBe(false)
    expect(preferenceSchema("home")!.safeParse("https://evil.example").success).toBe(false)
    expect(preferenceSchema("home")!.safeParse("/operations/demands").success).toBe(true)
  })

  it("groups record pages under one screen", () => {
    expect(screenPath("/registry/clients/9b2f1c3a-1111-2222-3333-444455556666/logs")).toBe("/registry/clients/:id/logs")
  })
})
