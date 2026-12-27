import { describe, expect, it } from "vitest"
import { organizationContact, updateOrganizationSchema } from "./organization.schema"

const base = { name: "Colégio Alfa", slug: "colegio-alfa", document: "", plan: "free", status: true }

describe("organization schema", () => {
  it("accepts an organization without contact data", () => {
    expect(updateOrganizationSchema.safeParse(base).success).toBe(true)
  })

  it("refuses an identifier with spaces or capitals", () => {
    expect(updateOrganizationSchema.safeParse({ ...base, slug: "Colégio Alfa" }).success).toBe(false)
  })

  it("reads the stored contact, ignoring what is not text", () => {
    const contact = organizationContact({ contact: { email: "a@b.com", phone: 1 }, brand: {} })
    expect(contact.email).toBe("a@b.com")
    expect(contact.phone).toBe("")
  })
})
