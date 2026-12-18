import { describe, expect, it, vi } from "vitest"

const findMany = vi.fn()
vi.mock("@/lib/prisma", () => ({ prisma: { recordAccess: { findMany: (...a: unknown[]) => findMany(...a) } } }))

import { canAccessRecord, visibleWhere } from "@/lib/record-access"

describe("canAccessRecord", () => {
  const base = { userId: "u1", recordId: "r1", ownerId: "u2", grantedIds: [] as string[] }

  it("lets an admin reach any record", () => {
    expect(canAccessRecord({ ...base, isAdmin: true })).toBe(true)
  })

  it("lets the owner reach it", () => {
    expect(canAccessRecord({ ...base, isAdmin: false, ownerId: "u1" })).toBe(true)
  })

  it("lets a user reach a record released to them", () => {
    expect(canAccessRecord({ ...base, isAdmin: false, grantedIds: ["r1"] })).toBe(true)
  })

  it("denies a stranger and records with no owner", () => {
    expect(canAccessRecord({ ...base, isAdmin: false })).toBe(false)
    expect(canAccessRecord({ ...base, isAdmin: false, ownerId: null })).toBe(false)
  })
})

describe("visibleWhere", () => {
  it("adds no restriction for admins", async () => {
    findMany.mockClear()
    expect(await visibleWhere({ organizationId: "o", userId: "u1", role: "ADMIN" }, "SHEET_SYNC")).toEqual({})
    expect(findMany).not.toHaveBeenCalled()
  })

  it("limits others to owned rows plus released ones, without using a top-level OR", async () => {
    findMany.mockResolvedValueOnce([{ recordId: "r9" }])
    expect(await visibleWhere({ organizationId: "o", userId: "u1", role: "USER" }, "SHEET_SYNC")).toEqual({
      AND: [{ OR: [{ createdByUserId: "u1" }, { id: { in: ["r9"] } }] }],
    })
  })

  it("uses the owner column of Rubeus accounts and skips the released clause when nothing was released", async () => {
    findMany.mockResolvedValueOnce([])
    expect(await visibleWhere({ organizationId: "o", userId: "u1", role: "MANAGER" }, "RUBEUS_CREDENTIAL")).toEqual({
      AND: [{ OR: [{ userId: "u1" }] }],
    })
  })
})
