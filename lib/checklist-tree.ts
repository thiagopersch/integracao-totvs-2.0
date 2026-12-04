// Pure rules of the task checklist tree. The tree is kept as a flat pre-order list with a
// `depth` per row; parents are derived from it.

/** Item, sub-item and sub-sub-item. */
export const CHECKLIST_MAX_DEPTH = 2

export type ChecklistLayout = { id: string; parentId: string | null }[]

type Row = { id: string; depth: number }

/** Database rows (already sorted by position) → pre-order list with depth. */
export function flattenChecklist<T extends { id: string; parentId: string | null }>(items: T[]): (T & { depth: number })[] {
  const ids = new Set(items.map((i) => i.id))
  const byParent = new Map<string | null, T[]>()
  for (const item of items) {
    const key = item.parentId && ids.has(item.parentId) ? item.parentId : null
    byParent.set(key, [...(byParent.get(key) ?? []), item])
  }
  const walk = (parentId: string | null, depth: number): (T & { depth: number })[] =>
    (byParent.get(parentId) ?? []).flatMap((item) => [{ ...item, depth: Math.min(depth, CHECKLIST_MAX_DEPTH) }, ...walk(item.id, depth + 1)])
  return walk(null, 0)
}

/** Pre-order list with depth → `{ id, parentId }` in the same order. */
export function toLayout(rows: Row[]): ChecklistLayout {
  const path: string[] = []
  return rows.map(({ id, depth }) => {
    path.length = Math.min(depth, path.length)
    const parentId = path[path.length - 1] ?? null
    path.push(id)
    return { id, parentId }
  })
}

/** Why a layout sent by the client can't be saved, or null when it is valid. */
export function layoutError(layout: ChecklistLayout, knownIds: Iterable<string>): string | null {
  const known = new Set(knownIds)
  const seen = new Set<string>()
  const path: string[] = []
  for (const { id, parentId } of layout) {
    if (!known.has(id) || seen.has(id)) return "A lista do checklist mudou — recarregue a tarefa"
    seen.add(id)
    // Pre-order: the parent must be on the branch currently open.
    const depth = parentId === null ? 0 : path.indexOf(parentId) + 1
    if (parentId !== null && depth === 0) return "Hierarquia do checklist inválida"
    if (depth > CHECKLIST_MAX_DEPTH) return "O checklist aceita até 3 níveis"
    path.length = depth
    path.push(id)
  }
  return seen.size === known.size ? null : "A lista do checklist mudou — recarregue a tarefa"
}

/** Index right after the item's last descendant. */
export function subtreeEnd(rows: Row[], index: number) {
  let end = index + 1
  while (end < rows.length && rows[end].depth > rows[index].depth) end++
  return end
}

const shift = <T extends Row>(rows: T[], delta: number) => rows.map((r) => ({ ...r, depth: r.depth + delta }))

/** Tab: becomes a child of the previous sibling, taking its sub-items. Same list when not possible. */
export function indentItem<T extends Row>(rows: T[], id: string): T[] {
  const i = rows.findIndex((r) => r.id === id)
  if (i <= 0 || rows[i - 1].depth < rows[i].depth) return rows
  const end = subtreeEnd(rows, i)
  const block = rows.slice(i, end)
  if (block.some((r) => r.depth >= CHECKLIST_MAX_DEPTH)) return rows
  return [...rows.slice(0, i), ...shift(block, 1), ...rows.slice(end)]
}

/** Shift+Tab: goes up one level, landing after its former parent's remaining sub-items. */
export function outdentItem<T extends Row>(rows: T[], id: string): T[] {
  const i = rows.findIndex((r) => r.id === id)
  if (i < 0 || rows[i].depth === 0) return rows
  const end = subtreeEnd(rows, i)
  let parent = i - 1
  while (rows[parent].depth >= rows[i].depth) parent--
  const parentEnd = subtreeEnd(rows, parent)
  return [...rows.slice(0, i), ...rows.slice(end, parentEnd), ...shift(rows.slice(i, end), -1), ...rows.slice(parentEnd)]
}

/** Removes one item; its sub-items go up one level. */
export function removeKeepingChildren<T extends Row>(rows: T[], id: string): T[] {
  const i = rows.findIndex((r) => r.id === id)
  if (i < 0) return rows
  const end = subtreeEnd(rows, i)
  return [...rows.slice(0, i), ...shift(rows.slice(i + 1, end), -1), ...rows.slice(end)]
}

/** Removes the item and everything under it. */
export function removeSubtree<T extends Row>(rows: T[], id: string): T[] {
  const i = rows.findIndex((r) => r.id === id)
  return i < 0 ? rows : [...rows.slice(0, i), ...rows.slice(subtreeEnd(rows, i))]
}

/**
 * Drop of `activeId` (with its sub-items) on the row `overId`, `levels` to the right (+) or left (−)
 * of where it started. The resulting depth is clamped to what the neighbours allow.
 */
export function moveItem<T extends Row>(rows: T[], activeId: string, overId: string, levels: number): T[] {
  const from = rows.findIndex((r) => r.id === activeId)
  if (from < 0) return rows
  const block = rows.slice(from, subtreeEnd(rows, from))
  // The dragged sub-items can't be a drop target — they travel with the item.
  if (block.slice(1).some((r) => r.id === overId)) return rows
  const over = rows.findIndex((r) => r.id === overId)
  if (over < 0) return rows
  const rest = [...rows.slice(0, from), ...rows.slice(from + block.length)]
  const overInRest = rest.findIndex((r) => r.id === overId)
  // Dragging down lands after the target row, dragging up before it.
  const at = overId === activeId ? from : over > from ? overInRest + 1 : overInRest
  const prev = rest[at - 1]
  const next = rest[at]
  const height = Math.max(...block.map((r) => r.depth)) - block[0].depth
  const max = Math.min(prev ? prev.depth + 1 : 0, CHECKLIST_MAX_DEPTH - height)
  const min = Math.min(next?.depth ?? 0, max)
  const depth = Math.max(min, Math.min(max, block[0].depth + levels))
  if (at === from && depth === block[0].depth) return rows
  return [...rest.slice(0, at), ...shift(block, depth - block[0].depth), ...rest.slice(at)]
}
