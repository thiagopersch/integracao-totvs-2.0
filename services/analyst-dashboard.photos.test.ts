import { describe, expect, it, vi } from "vitest"

const findMany = vi.fn(async (_args: unknown) => [{ email: "Ana@x.com", image: "account.webp" }])
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findMany: (args: unknown) => findMany(args) } } }))

const { analystPhotos } = await import("./analyst-dashboard.service")

describe("analystPhotos", () => {
  it("prefers the linked account, then the same e-mail in the organization, then the analyst's own", async () => {
    const photos = await analystPhotos("org", [
      { id: "linked", email: "l@x.com", photo: "old.webp", user: { image: "linked.webp" } },
      { id: "email", email: "ana@X.com", photo: null, user: null },
      { id: "saved", email: "s@x.com", photo: "saved.webp", user: null },
      { id: "none", email: null, photo: null, user: null },
    ])
    expect(Object.fromEntries(photos)).toEqual({ linked: "linked.webp", email: "account.webp", saved: "saved.webp", none: null })
    expect(findMany.mock.calls[0][0]).toMatchObject({ where: { email: { in: ["ana@X.com", "s@x.com"] }, memberships: { some: { organizationId: "org" } } } })
  })
})
