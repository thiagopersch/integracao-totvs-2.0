"use client"

import { useState } from "react"
import { ArrowDown, ArrowUp, GripVertical, SlidersHorizontal } from "lucide-react"
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core"
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { orderedIds, type DashboardLayoutPreference } from "@/lib/dashboard-layout"

export type DashboardBlock = { id: string; label: string }

/** Which cards and panels of the overview show, and in what order. Saved on each change. */
export function DashboardCustomize({
  groups,
  preference,
  onChange,
}: {
  groups: { title: string; blocks: DashboardBlock[] }[]
  preference: DashboardLayoutPreference | undefined
  onChange: (next: DashboardLayoutPreference) => void
}) {
  const [open, setOpen] = useState(false)
  const hidden = preference?.hidden ?? []
  const order = groups.flatMap((group) => orderedIds(group.blocks.map((b) => b.id), preference))

  const sensors = useSensors(
    // A few pixels before a drag starts, so a click on the handle is still a click.
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  function move(ids: string[], from: number, to: number) {
    onChange({ hidden, order: order.filter((id) => !ids.includes(id)).concat(arrayMove(ids, from, to)) })
  }

  function drop(ids: string[], { active, over }: DragEndEvent) {
    if (over && active.id !== over.id) move(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)))
  }

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        <SlidersHorizontal className="mr-2 h-4 w-4" /> Personalizar
      </Button>
      <Dialog open={open} onOpenChange={setOpen} dirty={false}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Personalizar visão geral</DialogTitle>
            <DialogDescription>Marque o que aparece e arraste para mudar a ordem. Vale só para você.</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-5">
            {groups.map((group) => {
              const ids = orderedIds(group.blocks.map((b) => b.id), preference)
              const labelOf = (id: string) => group.blocks.find((b) => b.id === id)!.label
              return (
                <section key={group.title} className="space-y-2">
                  <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{group.title}</h3>
                  {/* One context per group: a panel can't be dropped among the cards. */}
                  <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(event) => drop(ids, event)}>
                    <SortableContext items={ids} strategy={verticalListSortingStrategy}>
                      <ul className="space-y-1.5">
                        {ids.map((id, index) => (
                          <BlockRow
                            key={id}
                            id={id}
                            label={labelOf(id)}
                            shown={!hidden.includes(id)}
                            onShownChange={(shown) => onChange({ order, hidden: shown ? hidden.filter((h) => h !== id) : [...hidden, id] })}
                            onUp={index === 0 ? undefined : () => move(ids, index, index - 1)}
                            onDown={index === ids.length - 1 ? undefined : () => move(ids, index, index + 1)}
                          />
                        ))}
                      </ul>
                    </SortableContext>
                  </DndContext>
                </section>
              )
            })}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onChange({ order: [], hidden: [] })}>
              Restaurar padrão
            </Button>
            <Button type="button" onClick={() => setOpen(false)}>
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function BlockRow({
  id,
  label,
  shown,
  onShownChange,
  onUp,
  onDown,
}: {
  id: string
  label: string
  shown: boolean
  onShownChange: (shown: boolean) => void
  onUp?: () => void
  onDown?: () => void
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id })
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("flex items-center gap-2 rounded-lg border bg-background px-2 py-1", isDragging && "relative z-10 shadow-lg")}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        aria-label={`Arrastar ${label}`}
        className="cursor-grab touch-none rounded p-1 text-muted-foreground hover:text-foreground active:cursor-grabbing"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-4 w-4" />
      </button>
      <label className="flex flex-1 cursor-pointer items-center gap-2 text-sm">
        <Checkbox checked={shown} onCheckedChange={onShownChange} />
        {label}
      </label>
      <Button type="button" variant="ghost" size="sm" aria-label={`Subir ${label}`} disabled={!onUp} onClick={onUp}>
        <ArrowUp className="h-4 w-4" />
      </Button>
      <Button type="button" variant="ghost" size="sm" aria-label={`Descer ${label}`} disabled={!onDown} onClick={onDown}>
        <ArrowDown className="h-4 w-4" />
      </Button>
    </li>
  )
}
