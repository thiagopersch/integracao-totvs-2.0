"use client"

import { useMemo, useState, type ReactNode } from "react"
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PendingRegion } from "@/components/shared/pending-region"
import { cn } from "@/lib/utils"

export interface InsightColumn<T> {
  key: string
  label: string
  /** Number/string used for sorting; defaults to the row's `key` field. */
  sortValue?: (row: T) => number | string
  render?: (row: T) => ReactNode
  numeric?: boolean
}

/** Compact, sortable table for dashboard details (every table in the app can be sorted). */
export function InsightTable<T extends object>({
  title,
  rows,
  columns,
  pending = false,
  emptyMessage = "Nenhum dado disponível",
  maxRows = 50,
  initialSort,
}: {
  title: string
  rows: T[]
  columns: InsightColumn<T>[]
  pending?: boolean
  emptyMessage?: string
  maxRows?: number
  initialSort?: { key: string; direction: "asc" | "desc" }
}) {
  const [sort, setSort] = useState<{ key: string; direction: "asc" | "desc" } | null>(initialSort ?? null)

  const sorted = useMemo(() => {
    if (!sort) return rows
    const col = columns.find((c) => c.key === sort.key)
    if (!col) return rows
    const value = (row: T) => (col.sortValue ? col.sortValue(row) : ((row as Record<string, unknown>)[col.key] as number | string))
    return [...rows].sort((a, b) => {
      const va = value(a)
      const vb = value(b)
      const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "pt-BR")
      return sort.direction === "asc" ? cmp : -cmp
    })
  }, [rows, columns, sort])

  function toggle(key: string) {
    setSort((prev) => (prev?.key === key ? { key, direction: prev.direction === "asc" ? "desc" : "asc" } : { key, direction: "desc" }))
  }

  return (
    <PendingRegion pending={pending}>
      <Card className="h-full">
        <CardHeader>
          <CardTitle className="text-sm">{title}</CardTitle>
        </CardHeader>
        <CardContent>
          {rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{emptyMessage}</p>
          ) : (
            <>
              {/* Phones (< md): each row becomes a stacked card; sorting moves to a select. */}
              <div className="space-y-3 md:hidden">
                <div className="flex items-center gap-2">
                  <label className="sr-only" htmlFor={`sort-${title}`}>Ordenar por</label>
                  <select
                    id={`sort-${title}`}
                    className="h-10 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm"
                    value={sort?.key ?? ""}
                    onChange={(e) => e.target.value && setSort({ key: e.target.value, direction: sort?.direction ?? "desc" })}
                  >
                    <option value="">Ordenar por…</option>
                    {columns.map((c) => (
                      <option key={c.key} value={c.key}>{c.label}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    aria-label="Inverter ordem"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border"
                    onClick={() => sort && setSort({ key: sort.key, direction: sort.direction === "asc" ? "desc" : "asc" })}
                  >
                    {sort?.direction === "asc" ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}
                  </button>
                </div>
                {sorted.slice(0, maxRows).map((row, i) => (
                  <div key={i} className="space-y-1 rounded-lg border p-3">
                    {columns.map((c) => (
                      <div key={c.key} className="flex items-center justify-between gap-3 text-sm">
                        <span className="text-xs text-muted-foreground">{c.label}</span>
                        <span className="min-w-0 truncate text-right tabular-nums">{c.render ? c.render(row) : String((row as Record<string, unknown>)[c.key] ?? "")}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
              <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    {columns.map((c) => {
                      const active = sort?.key === c.key
                      const Icon = !active ? ArrowUpDown : sort.direction === "asc" ? ArrowUp : ArrowDown
                      return (
                        <th key={c.key} className={cn("whitespace-nowrap px-2 py-2 font-medium", c.numeric && "text-right")}>
                          <button type="button" onClick={() => toggle(c.key)} className="inline-flex items-center gap-1 hover:text-foreground">
                            {c.label}
                            <Icon className="h-3 w-3" />
                          </button>
                        </th>
                      )
                    })}
                  </tr>
                </thead>
                <tbody>
                  {sorted.slice(0, maxRows).map((row, i) => (
                    <tr key={i} className="border-b last:border-0">
                      {columns.map((c) => (
                        <td key={c.key} className={cn("whitespace-nowrap px-2 py-2", c.numeric && "text-right tabular-nums")}>
                          {c.render ? c.render(row) : String((row as Record<string, unknown>)[c.key] ?? "")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </PendingRegion>
  )
}
