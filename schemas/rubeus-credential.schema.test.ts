import { describe, expect, it } from "vitest"
import { createRubeusCredentialSchema, updateRubeusCredentialSchema, useRubeusCredentialSchema } from "@/schemas/rubeus-credential.schema"

describe("rubeus credential schemas", () => {
  it("requires name, a valid e-mail and a password to create", () => {
    expect(createRubeusCredentialSchema.safeParse({ name: "Suporte", email: "a@b.com", password: "s3nha" }).success).toBe(true)
    expect(createRubeusCredentialSchema.safeParse({ name: "Suporte", email: "not-an-email", password: "s3nha" }).success).toBe(false)
    expect(createRubeusCredentialSchema.safeParse({ name: "", email: "a@b.com", password: "s3nha" }).success).toBe(false)
    expect(createRubeusCredentialSchema.safeParse({ name: "S", email: "a@b.com", password: "" }).success).toBe(false)
  })

  it("keeps the password as typed (spaces can be part of it)", () => {
    expect(createRubeusCredentialSchema.parse({ name: "S", email: "a@b.com", password: " a b " }).password).toBe(" a b ")
  })

  it("lets an edit omit the password", () => {
    const parsed = updateRubeusCredentialSchema.parse({ name: "S", email: "a@b.com" })
    expect(parsed.password).toBeUndefined()
    expect(parsed.isActive).toBe(true)
  })

  it("names the saved account by uuid only", () => {
    expect(useRubeusCredentialSchema.safeParse({ credentialId: "nope" }).success).toBe(false)
    expect(useRubeusCredentialSchema.safeParse({ credentialId: "7d6a0a5e-6b0b-4c58-9c5e-3b6f0d3f1a11" }).success).toBe(true)
  })
})
