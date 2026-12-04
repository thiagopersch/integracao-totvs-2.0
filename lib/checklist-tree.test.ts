import { describe, expect, it } from "vitest"
import { flattenChecklist, indentItem, layoutError, moveItem, outdentItem, removeKeepingChildren, removeSubtree, toLayout } from "./checklist-tree"

/** "a b.1 c.2" → rows with depth. */
const rows = (spec: string) => spec.split(" ").map((s) => ({ id: s.split(".")[0], depth: Number(s.split(".")[1] ?? 0) }))
const text = (list: { id: string; depth: number }[]) => list.map((r) => (r.depth ? `${r.id}.${r.depth}` : r.id)).join(" ")

describe("checklist tree", () => {
  it("flattens database rows into pre-order and back", () => {
    const flat = flattenChecklist([
      { id: "a", parentId: null },
      { id: "c", parentId: null },
      { id: "b", parentId: "a" },
    ])
    expect(text(flat)).toBe("a b.1 c")
    expect(toLayout(flat)).toEqual([
      { id: "a", parentId: null },
      { id: "b", parentId: "a" },
      { id: "c", parentId: null },
    ])
  })

  it("indents under the previous sibling, up to three levels", () => {
    expect(text(indentItem(rows("a b c.1"), "b"))).toBe("a b.1 c.2")
    expect(text(indentItem(rows("a b.1"), "b"))).toBe("a b.1")
    expect(text(indentItem(rows("a b c.1 d.2"), "b"))).toBe("a b c.1 d.2")
    expect(text(indentItem(rows("a"), "a"))).toBe("a")
  })

  it("outdents after the former parent's other children", () => {
    expect(text(outdentItem(rows("a b.1 c.2 d.1 e"), "b"))).toBe("a d.1 b c.1 e")
    expect(text(outdentItem(rows("a"), "a"))).toBe("a")
  })

  it("removes one item or the whole subtree", () => {
    expect(text(removeKeepingChildren(rows("a b.1 c.2 d"), "a"))).toBe("b c.1 d")
    expect(text(removeSubtree(rows("a b.1 c.2 d"), "a"))).toBe("d")
  })

  it("moves a subtree by drag, clamping the depth", () => {
    expect(text(moveItem(rows("a b.1 c"), "a", "c", 0))).toBe("c a b.1")
    expect(text(moveItem(rows("a b c"), "c", "b", 1))).toBe("a c.1 b")
    expect(text(moveItem(rows("a b"), "b", "b", 5))).toBe("a b.1")
    expect(text(moveItem(rows("a b.1"), "b", "b", -1))).toBe("a b")
    expect(text(moveItem(rows("a b.1 c.1"), "b", "b", -1))).toBe("a b.1 c.1")
    expect(text(moveItem(rows("a b.1"), "a", "b", 0))).toBe("a b.1")
  })

  it("rejects layouts that can't be saved", () => {
    const ok = toLayout(rows("a b.1 c.2 d"))
    expect(layoutError(ok, ["a", "b", "c", "d"])).toBeNull()
    expect(layoutError(ok, ["a", "b", "c"])).not.toBeNull()
    expect(layoutError(ok.slice(1), ["a", "b", "c", "d"])).not.toBeNull()
    expect(layoutError([{ id: "b", parentId: "a" }, { id: "a", parentId: null }], ["a", "b"])).not.toBeNull()
    expect(layoutError([{ id: "a", parentId: "a" }], ["a"])).not.toBeNull()
    expect(layoutError(toLayout(rows("a b.1 c.2")).concat({ id: "d", parentId: "c" }), ["a", "b", "c", "d"])).toBe("O checklist aceita até 3 níveis")
  })
})
