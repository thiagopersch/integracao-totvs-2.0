import { describe, expect, it } from "vitest"
import { activeFirst } from "@/lib/list-order"

describe("activeFirst", () => {
  it("puts the on/off column before any order", () => {
    expect(activeFirst("status", { name: "asc" })).toEqual([{ status: "desc" }, { name: "asc" }])
    expect(activeFirst("status", [{ favorite: "desc" }, { name: "asc" }])).toHaveLength(3)
  })

  it("leaves the order alone when the person sorts by that column", () => {
    expect(activeFirst("status", { status: "asc" }, { field: "status", direction: "asc" })).toEqual([{ status: "asc" }])
  })
})
