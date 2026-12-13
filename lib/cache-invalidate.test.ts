import { describe, expect, it } from "vitest"
import { strongestPerTag } from "./cache-invalidate"

describe("strongestPerTag", () => {
  it("drops the stale-while-revalidate mark of a tag that also expires now", () => {
    const items = [
      { tag: "projects", profile: { expire: 0 } },
      { tag: "projects", profile: "max" },
      { tag: "clients", profile: "max" },
    ]
    expect(strongestPerTag(items)).toEqual([items[0], items[2]])
  })
})
