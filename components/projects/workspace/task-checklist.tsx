"use client"

import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent, type DragMoveEvent } from "@dnd-kit/core"
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { CheckSquare, GripVertical, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { ProgressCell } from "@/components/projects/project-badges"
import { AddRow, Section, autosize } from "@/components/projects/workspace/task-sheet-parts"
import { addChecklistItem, deleteChecklistItem, reorderChecklistItems, updateChecklistItem } from "@/actions/project-tasks"
import {
  CHECKLIST_MAX_DEPTH,
  flattenChecklist,
  indentItem,
  moveItem,
  outdentItem,
  removeKeepingChildren,
  removeSubtree,
  subtreeEnd,
  toLayout,
} from "@/lib/checklist-tree"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import type { TaskDetail } from "@/components/projects/workspace/types"

const INDENT = 24
const MAX_LENGTH = 300

/** `saved` is the title in the database — null while the row only exists on screen. */
type Item = { id: string; depth: number; title: string; done: boolean; saved: string | null }
type Result = { success: boolean; error?: string; task?: TaskDetail }
type Focus = { id: string; caret: number }

function newId() {
  // randomUUID only exists on secure origins (https / localhost).
  if (crypto.randomUUID) return crypto.randomUUID()
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16),
  )
}

const newItem = (depth: number, title = ""): Item => ({ id: newId(), depth, title, done: false, saved: null })

/** The tree as the database knows it: unsaved rows are left out. */
const savedLayout = (items: Item[]) => toLayout(items.filter((i) => i.saved === null).reduce((list, draft) => removeKeepingChildren(list, draft.id), items))

/** Server rows, keeping text still being typed and rows not saved yet. */
function merge(server: TaskDetail["checklistItems"], local: Item[]): Item[] {
  const byId = new Map(local.map((i) => [i.id, i]))
  const next: Item[] = flattenChecklist(server).map(({ id, depth, title, done }) => {
    const mine = byId.get(id)
    const dirty = mine && mine.saved !== null && mine.title !== mine.saved
    return { id, depth, done, title: dirty ? mine.title : title, saved: title }
  })
  local.forEach((item, index) => {
    if (item.saved !== null) return
    const after = next.findIndex((i) => i.id === local[index - 1]?.id)
    next.splice(index === 0 ? 0 : after < 0 ? next.length : after + 1, 0, item)
  })
  return next
}

/**
 * Task checklist edited in place like a Notion to-do list: type to edit, Enter / Backspace to add and
 * remove, Tab / Shift+Tab to nest, drag the grip to reorder or move between parents.
 * Mount with `key={taskId}`.
 */
export function TaskChecklist({
  projectId,
  taskId,
  serverItems,
  canUpdate,
  onSaved,
}: {
  projectId: string
  taskId: string
  serverItems: TaskDetail["checklistItems"]
  canUpdate: boolean
  onSaved: (task?: TaskDetail) => void
}) {
  const [items, setItems] = useState<Item[]>(() => merge(serverItems, []))
  const [seen, setSeen] = useState<TaskDetail["checklistItems"] | null>(serverItems)
  const [pending, setPending] = useState(0)
  // Server data replaces the screen only when no save of ours is still on its way.
  if (seen !== serverItems && pending === 0) {
    setSeen(serverItems)
    setItems(merge(serverItems, items))
  }

  /** Latest list, readable by handlers that run before the next render (blur after Enter). */
  const itemsRef = useRef(items)
  const queue = useRef(Promise.resolve())
  const focus = useRef<Focus | null>(null)
  const inputs = useRef(new Map<string, HTMLTextAreaElement>())

  useLayoutEffect(() => {
    itemsRef.current = items
    const target = focus.current
    const el = target && inputs.current.get(target.id)
    if (!target || !el) return
    focus.current = null
    el.focus()
    el.setSelectionRange(target.caret, target.caret)
  })

  function apply(next: Item[]) {
    itemsRef.current = next
    setItems(next)
  }

  const patchItem = (id: string, data: Partial<Item>) => apply(itemsRef.current.map((i) => (i.id === id ? { ...i, ...data } : i)))

  /** Saves run one after the other, in the order the edits were made. */
  function enqueue(action: () => Promise<Result>, onError?: () => void) {
    setPending((n) => n + 1)
    onSaved()
    queue.current = queue.current.then(async () => {
      const result = await action().catch((): Result => ({ success: false }))
      if (!result.success) {
        toast.error(result.error || "Erro ao salvar")
        onError?.()
        setSeen(null) // Back to what the server has.
      }
      setPending((n) => n - 1)
      onSaved(result.task)
    })
  }

  /** Applies a change of order / hierarchy and saves it when the saved rows are affected. */
  function restructure(next: Item[]) {
    const before = JSON.stringify(savedLayout(itemsRef.current))
    apply(next)
    const layout = savedLayout(next)
    if (JSON.stringify(layout) !== before) enqueue(() => reorderChecklistItems(projectId, taskId, layout, taskId))
  }

  /** Saves the typed title of one row. An emptied title is not saved. */
  function commit(id: string) {
    const item = itemsRef.current.find((i) => i.id === id)
    const title = item?.title.trim()
    if (!item || !title || title === item.saved) return
    patchItem(id, { saved: title, title })
    if (item.saved === null) {
      const layout = savedLayout(itemsRef.current)
      enqueue(
        () => addChecklistItem(projectId, taskId, { id, title }, layout, taskId),
        () => patchItem(id, { saved: null }), // Keeps the typed text on screen.
      )
    } else {
      enqueue(() => updateChecklistItem(projectId, id, { title }, taskId))
    }
  }

  // Closing the panel doesn't always blur the field — save what is left.
  const flush = useRef(() => {})
  useEffect(() => {
    flush.current = () => itemsRef.current.forEach((i) => commit(i.id))
  })
  useEffect(() => () => flush.current(), [])

  function onBlur(id: string) {
    // The row is only being moved: it gets the focus back after the render.
    if (focus.current?.id === id) return
    const item = itemsRef.current.find((i) => i.id === id)
    if (!item) return
    if (item.title.trim()) commit(id)
    else if (item.saved === null) apply(removeKeepingChildren(itemsRef.current, id))
    else patchItem(id, { title: item.saved })
  }

  /** Removes a row; `keepChildren` moves its sub-items up instead of deleting them. */
  function remove(id: string, keepChildren: boolean) {
    const item = itemsRef.current.find((i) => i.id === id)
    if (!item) return
    apply((keepChildren || item.saved === null ? removeKeepingChildren : removeSubtree)(itemsRef.current, id))
    if (item.saved !== null) enqueue(() => deleteChecklistItem(projectId, id, keepChildren, taskId))
  }

  /** Inserts an unsaved row at `index` and puts the cursor in it. */
  function insert(index: number, item: Item) {
    focus.current = { id: item.id, caret: 0 }
    apply([...itemsRef.current.slice(0, index), item, ...itemsRef.current.slice(index)])
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>, id: string) {
    const list = itemsRef.current
    const index = list.findIndex((i) => i.id === id)
    const item = list[index]
    if (!item || event.nativeEvent.isComposing) return
    const { selectionStart: start, selectionEnd: end } = event.currentTarget
    const collapsed = start === end

    if (event.key === "Escape") {
      event.preventDefault()
      event.stopPropagation() // Leaves the field without closing the panel.
      event.currentTarget.blur()
      return
    }
    if (!canUpdate) return

    const move = (next: Item[]) => {
      focus.current = { id, caret: start }
      restructure(next)
      // Nothing changed on screen: no render will consume the pending focus.
      if (next === list) focus.current = null
    }

    if (event.key === "Enter") {
      event.preventDefault()
      if (!item.title.trim()) {
        if (item.depth > 0) move(outdentItem(list, id))
        return
      }
      if (start === 0) {
        const blank = newItem(item.depth)
        focus.current = { id, caret: 0 }
        apply([...list.slice(0, index), blank, ...list.slice(index)])
        return
      }
      const rest = item.title.slice(end).trimStart()
      patchItem(id, { title: item.title.slice(0, start) })
      commit(id)
      insert(subtreeEnd(itemsRef.current, index), newItem(item.depth, rest))
    } else if (event.key === "Tab") {
      const next = event.shiftKey ? outdentItem(list, id) : indentItem(list, id)
      // When it can't nest further, Tab keeps moving the focus as usual (keyboard accessibility).
      if (next === list) return
      event.preventDefault()
      move(next)
    } else if (event.key === "Backspace" && item.title === "") {
      event.preventDefault()
      if (item.depth > 0) return move(outdentItem(list, id))
      const target = list[index - 1] ?? list[subtreeEnd(list, index) > index + 1 ? index + 1 : subtreeEnd(list, index)]
      if (target) focus.current = { id: target.id, caret: target.title.length }
      remove(id, true)
    } else if ((event.key === "ArrowUp" && collapsed && start === 0) || (event.key === "ArrowDown" && collapsed && start === item.title.length)) {
      const target = list[index + (event.key === "ArrowUp" ? -1 : 1)]
      if (!target) return
      event.preventDefault()
      inputs.current.get(target.id)?.focus()
    }
  }

  // ── Drag and drop ─────────────────────────────────────────────────────────

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  const [drag, setDrag] = useState<{ activeId: string; overId: string; levels: number } | null>(null)
  const levelsOf = (x: number) => Math.round(x / INDENT)

  function onDragMove({ active, over, delta }: DragMoveEvent) {
    const next = { activeId: String(active.id), overId: String(over?.id ?? active.id), levels: levelsOf(delta.x) }
    setDrag((prev) => (prev && prev.overId === next.overId && prev.levels === next.levels && prev.activeId === next.activeId ? prev : next))
  }

  function onDragEnd({ active, over, delta }: DragEndEvent) {
    setDrag(null)
    if (!over) return
    const next = moveItem(itemsRef.current, String(active.id), String(over.id), levelsOf(delta.x))
    if (next !== itemsRef.current) restructure(next)
  }

  // The dragged item's sub-items travel with it, so they are hidden meanwhile.
  const activeIndex = drag ? items.findIndex((i) => i.id === drag.activeId) : -1
  const hidden = activeIndex < 0 ? 0 : subtreeEnd(items, activeIndex) - activeIndex - 1
  const visible = hidden ? [...items.slice(0, activeIndex + 1), ...items.slice(activeIndex + 1 + hidden)] : items
  const projectedDepth = drag ? moveItem(items, drag.activeId, drag.overId, drag.levels).find((i) => i.id === drag.activeId)?.depth : undefined

  const [confirm, setConfirm] = useState<string | null>(null)
  const saved = items.filter((i) => i.saved !== null)
  const done = saved.filter((i) => i.done).length

  return (
    <Section icon={CheckSquare} title="Checklist" count={saved.length ? `${done}/${saved.length}` : undefined}>
      {saved.length > 0 && <ProgressCell value={(done / saved.length) * 100} />}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={({ active }) => setDrag({ activeId: String(active.id), overId: String(active.id), levels: 0 })}
        onDragMove={onDragMove}
        onDragCancel={() => setDrag(null)}
        onDragEnd={onDragEnd}
      >
        <SortableContext items={visible.map((i) => i.id)} strategy={verticalListSortingStrategy}>
          <ul className="space-y-0.5">
            {visible.map((item) => {
              const index = items.indexOf(item)
              const dragged = drag?.activeId === item.id
              return (
                <ChecklistRow
                  key={item.id}
                  item={item}
                  depth={dragged ? (projectedDepth ?? item.depth) : item.depth}
                  hiddenCount={dragged ? hidden : 0}
                  canUpdate={canUpdate}
                  inputRef={(el) => {
                    if (el) inputs.current.set(item.id, el)
                    else inputs.current.delete(item.id)
                  }}
                  onChange={(title) => patchItem(item.id, { title })}
                  onKeyDown={(e) => onKeyDown(e, item.id)}
                  onBlur={() => onBlur(item.id)}
                  onToggle={(checked) => {
                    patchItem(item.id, { done: checked })
                    enqueue(() => updateChecklistItem(projectId, item.id, { done: checked }, taskId))
                  }}
                  onAddChild={() => insert(subtreeEnd(itemsRef.current, index), newItem(item.depth + 1))}
                  onDelete={() => (subtreeEnd(items, index) > index + 1 ? setConfirm(item.id) : remove(item.id, false))}
                />
              )
            })}
          </ul>
        </SortableContext>
      </DndContext>
      {canUpdate && (
        <AddRow
          placeholder="Adicionar item"
          disabled={false}
          onAdd={async (title) => {
            const item = newItem(0, title.slice(0, MAX_LENGTH))
            apply([...itemsRef.current, item])
            commit(item.id)
            return true
          }}
        />
      )}
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
        title="Remover item"
        description="Este item e todos os subitens dele serão removidos."
        confirmLabel="Remover"
        variant="destructive"
        onConfirm={() => {
          if (confirm) remove(confirm, false)
          setConfirm(null)
        }}
      />
    </Section>
  )
}

function ChecklistRow({
  item,
  depth,
  hiddenCount,
  canUpdate,
  inputRef,
  onChange,
  onKeyDown,
  onBlur,
  onToggle,
  onAddChild,
  onDelete,
}: {
  item: Item
  depth: number
  hiddenCount: number
  canUpdate: boolean
  inputRef: (el: HTMLTextAreaElement | null) => void
  onChange: (title: string) => void
  onKeyDown: (event: React.KeyboardEvent<HTMLTextAreaElement>) => void
  onBlur: () => void
  onToggle: (done: boolean) => void
  onAddChild: () => void
  onDelete: () => void
}) {
  const draft = item.saved === null
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id, disabled: !canUpdate || draft })
  const textarea = useRef<HTMLTextAreaElement | null>(null)

  useLayoutEffect(() => {
    if (textarea.current) autosize(textarea.current)
  }, [item.title, depth])
  // Re-measures when the panel is resized.
  useEffect(() => {
    const el = textarea.current
    if (!el) return
    const observer = new ResizeObserver(() => autosize(el))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const action = "h-7 w-7 shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"

  return (
    <li
      ref={setNodeRef}
      // Horizontal movement shows as indentation, not as an offset of the row.
      style={{ transform: CSS.Translate.toString(transform && { ...transform, x: 0 }), transition, paddingLeft: 8 + depth * INDENT }}
      className={cn("group flex items-start gap-2 rounded-md py-0.5 pr-2 hover:bg-muted/50", isDragging && "relative z-10 bg-muted shadow-md")}
    >
      {canUpdate && (
        <button
          type="button"
          className="-ml-1 mt-1.5 cursor-grab touch-none text-muted-foreground opacity-0 group-hover:opacity-100 active:cursor-grabbing pointer-coarse:opacity-100"
          aria-label="Arrastar para reordenar"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-4 w-4" />
        </button>
      )}
      <Checkbox checked={item.done} disabled={!canUpdate || draft} onCheckedChange={onToggle} />
      <textarea
        ref={(el) => {
          textarea.current = el
          inputRef(el)
        }}
        rows={1}
        value={item.title}
        readOnly={!canUpdate}
        maxLength={MAX_LENGTH}
        aria-label="Texto do item"
        placeholder="Item"
        onChange={(e) => onChange(e.target.value.replace(/[\r\n]+/g, " "))}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
        className={cn(
          "min-w-0 flex-1 resize-none overflow-hidden bg-transparent py-1.5 text-sm leading-5 outline-none placeholder:text-muted-foreground",
          item.done && "text-muted-foreground line-through",
        )}
      />
      {hiddenCount > 0 && <span className="mt-1.5 text-xs text-muted-foreground">+{hiddenCount}</span>}
      {canUpdate && (
        <>
          {depth < CHECKLIST_MAX_DEPTH && !draft && (
            <Button size="icon" variant="ghost" className={action} aria-label="Adicionar subitem" onClick={onAddChild}>
              <Plus className="h-3.5 w-3.5" />
            </Button>
          )}
          <Button size="icon" variant="ghost" className={action} aria-label="Remover item" onClick={onDelete}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </>
      )}
    </li>
  )
}
