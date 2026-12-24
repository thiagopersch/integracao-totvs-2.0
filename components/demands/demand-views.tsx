"use client"

import { useState } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { ColorBadge } from "@/components/shared/color-badge"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"

export type DemandViewRow = {
  id: string
  name: string
  date: string | Date
  status: string
  client: { name: string; color: string } | null
  demandAnalysts: { analyst: { name: string } }[]
}

interface Props<T extends DemandViewRow> {
  rows: T[]
  total: number
  statuses: Record<string, string>
  colors: Record<string, string>
  onOpen?: (row: T) => void
}

const day = (value: string | Date) => new Date(value).toISOString().slice(0, 10)
const br = (ymd: string) => ymd.split("-").reverse().join("/")

function Shown({ shown, total }: { shown: number; total: number }) {
  if (shown >= total) return null
  return (
    <p className="text-sm text-muted-foreground">
      Mostrando {shown} de {total}. Use a busca e os filtros da lista para reduzir.
    </p>
  )
}

/** Columns by status; a card moves by dragging or by its own status select (keyboard and touch). */
export function DemandBoard<T extends DemandViewRow>({ rows, total, statuses, colors, onOpen, onMove }: Props<T> & { onMove?: (row: T, status: string) => void }) {
  const [dragged, setDragged] = useState<T | null>(null)
  const items = Object.entries(statuses).map(([value, label]) => ({ value, label }))

  return (
    <div className="space-y-3">
      <Shown shown={rows.length} total={total} />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {items.map((column) => {
          const cards = rows.filter((row) => row.status === column.value)
          return (
            <section
              key={column.value}
              aria-label={column.label}
              className="min-w-0 space-y-2 rounded-xl border border-border bg-card p-3"
              onDragOver={(e) => onMove && e.preventDefault()}
              onDrop={() => {
                if (dragged && dragged.status !== column.value) onMove?.(dragged, column.value)
                setDragged(null)
              }}
            >
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <span className="size-2 rounded-full" style={{ background: colors[column.value] }} />
                {column.label} <span className="text-muted-foreground">{cards.length}</span>
              </h2>
              {cards.map((row) => (
                <article
                  key={row.id}
                  draggable={!!onMove}
                  onDragStart={() => setDragged(row)}
                  className={cn("space-y-2 rounded-lg border border-border bg-background p-3 text-sm", onMove && "cursor-grab")}
                >
                  <button type="button" className="block w-full break-words text-left font-medium hover:underline" disabled={!onOpen} onClick={() => onOpen?.(row)}>
                    {row.name}
                  </button>
                  {row.client && <ColorBadge label={row.client.name} color={row.client.color} solid className="max-w-full" />}
                  <p className="break-words text-xs text-muted-foreground">
                    {br(day(row.date))}
                    {row.demandAnalysts.length > 0 ? ` · ${row.demandAnalysts.map((a) => a.analyst.name).join(", ")}` : ""}
                  </p>
                  {onMove && (
                    <Select items={items} value={row.status} onValueChange={(v) => v && v !== row.status && onMove(row, v)}>
                      <SelectTrigger className="w-full" aria-label={`Situação de ${row.name}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {items.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </article>
              ))}
            </section>
          )
        })}
      </div>
    </div>
  )
}

export function DemandCalendar<T extends DemandViewRow>({ rows, total, colors, onOpen }: Props<T>) {
  const [month, setMonth] = useState(() => (rows[0] ? day(rows[0].date) : new Date().toISOString()).slice(0, 7))
  const [year, number] = month.split("-").map(Number) as [number, number]
  const first = new Date(Date.UTC(year, number - 1, 1))
  const days = new Date(Date.UTC(year, number, 0)).getUTCDate()
  const move = (delta: number) => setMonth(new Date(Date.UTC(year, number - 1 + delta, 1)).toISOString().slice(0, 7))
  const text = first.toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" })
  const label = text.charAt(0).toUpperCase() + text.slice(1)

  return (
    <div className="space-y-3">
      <Shown shown={rows.length} total={total} />
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" aria-label="Mês anterior" onClick={() => move(-1)}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <h2 className="min-w-40 text-center text-sm font-semibold">{label}</h2>
        <Button variant="outline" size="sm" aria-label="Próximo mês" onClick={() => move(1)}>
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
      <div className="grid gap-1 md:grid-cols-7">
        {["dom", "seg", "ter", "qua", "qui", "sex", "sáb"].map((name) => (
          <div key={name} className="hidden text-center text-xs text-muted-foreground md:block">
            {name}
          </div>
        ))}
        {Array.from({ length: first.getUTCDay() }, (_, i) => (
          <div key={`blank-${i}`} className="hidden md:block" />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const date = `${month}-${String(i + 1).padStart(2, "0")}`
          const list = rows.filter((row) => day(row.date) === date)
          return (
            // Phones list only the days that have something.
            <div key={date} className={cn("min-h-24 min-w-0 space-y-1 rounded-lg border border-border p-1.5", list.length === 0 && "hidden md:block")}>
              <p className="text-xs text-muted-foreground">{i + 1}</p>
              {list.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  disabled={!onOpen}
                  onClick={() => onOpen?.(row)}
                  title={row.client ? `${row.client.name} · ${row.name}` : row.name}
                  className="block w-full truncate rounded border-l-2 bg-muted/50 px-1 py-0.5 text-left text-xs hover:bg-muted"
                  style={{ borderColor: colors[row.status] }}
                >
                  {row.name}
                </button>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
