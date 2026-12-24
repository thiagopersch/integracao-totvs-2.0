"use client"

import { useState } from "react"
import { ArrowDown, ArrowUp, SlidersHorizontal } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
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

  function move(ids: string[], index: number, step: number) {
    const next = [...ids]
    ;[next[index], next[index + step]] = [next[index + step], next[index]]
    onChange({ hidden, order: order.filter((id) => !ids.includes(id)).concat(next) })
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
            <DialogDescription>Escolha o que aparece e a ordem. Vale só para você.</DialogDescription>
          </DialogHeader>
          {groups.map((group) => {
            const ids = orderedIds(group.blocks.map((b) => b.id), preference)
            return (
              <div key={group.title} className="space-y-1">
                <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{group.title}</p>
                {ids.map((id, index) => {
                  const label = group.blocks.find((b) => b.id === id)!.label
                  return (
                    <div key={id} className="flex items-center gap-2">
                      <label className="flex flex-1 cursor-pointer items-center gap-2 text-sm">
                        <Checkbox
                          checked={!hidden.includes(id)}
                          onCheckedChange={(checked) =>
                            onChange({ order, hidden: checked ? hidden.filter((h) => h !== id) : [...hidden, id] })
                          }
                        />
                        {label}
                      </label>
                      <Button type="button" variant="ghost" size="sm" aria-label={`Subir ${label}`} disabled={index === 0} onClick={() => move(ids, index, -1)}>
                        <ArrowUp className="h-4 w-4" />
                      </Button>
                      <Button type="button" variant="ghost" size="sm" aria-label={`Descer ${label}`} disabled={index === ids.length - 1} onClick={() => move(ids, index, 1)}>
                        <ArrowDown className="h-4 w-4" />
                      </Button>
                    </div>
                  )
                })}
              </div>
            )
          })}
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
