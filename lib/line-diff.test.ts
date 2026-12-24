import { describe, expect, it } from "vitest"
import { lineDiff } from "./line-diff"

const summary = (before: string, after: string) => lineDiff(before, after)!.map((r) => `${r.type}:${r.left?.text ?? ""}|${r.right?.text ?? ""}`)

describe("lineDiff", () => {
  it("pairs changed lines and marks additions and removals", () => {
    expect(summary("select a\nfrom t\nwhere x = 1", "select a\nfrom t\nwhere x = 2\norder by a")).toEqual([
      "same:select a|select a",
      "same:from t|from t",
      "changed:where x = 1|where x = 2",
      "added:|order by a",
    ])
    expect(summary("a\nb\nc", "a\nc")).toEqual(["same:a|a", "removed:b|", "same:c|c"])
  })
  it("ignores the line ending style and keeps each side's numbering", () => {
    const rows = lineDiff("a\r\nb", "x\na\nb")!
    expect(rows.map((r) => [r.type, r.left?.line, r.right?.line])).toEqual([["added", undefined, 1], ["same", 1, 2], ["same", 2, 3]])
  })
  it("gives up on texts too large to compare", () => {
    const big = (p: string) => Array.from({ length: 2100 }, (_, i) => `${p}${i}`).join("\n")
    expect(lineDiff(big("a"), big("b"))).toBeNull()
  })
})
