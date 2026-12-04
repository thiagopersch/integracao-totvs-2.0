"use client"

import { useState } from "react"
import TablePagination from "@mui/material/TablePagination"
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

/**
 * Phone layout of `DataTable`: one card per row instead of a table many screens wide. The column that
 * identifies the record titles the card, the next ones are listed and the rest open with "Ver mais".
 */

/** Column ids that identify a record, in order of preference. */
const TITLE_IDS = ["name", "title", "client"]

/** Fields shown before "Ver mais". */
const VISIBLE_FIELDS = 4

export type CardColumn = { id: string; label: string; kind: "field" | "compact" | "actions" }

export type CardRow<TData> = { id: string; index: number; original: TData }

type Sort = { field: string; direction: "asc" | "desc" }

interface DataTableCardsProps<TData> {
  columns: CardColumn[]
  rows: CardRow<TData>[]
  renderCell: (columnId: string, row: CardRow<TData>) => React.ReactNode
  sortable: CardColumn[]
  sort?: Sort
  onSortChange: (sort: Sort) => void
  selectable: boolean
  selectedIds: Set<string>
  onSelect: (ids: string[], selected: boolean) => void
  onRowClick?: (row: TData) => void
  isRowHighlighted?: (row: TData) => boolean
  expanded?: (row: TData) => React.ReactNode
  loading: boolean
  emptyMessage: string
  page: number
  pageSize: number
  total: number
  pageSizeOptions: number[]
  onPageChange: (page: number) => void
  onPageSizeChange: (pageSize: number) => void
}

/** Clicks on these never trigger `onRowClick`. */
const INTERACTIVE_SELECTOR = "button, a, input, label, select, textarea, [role=checkbox], [role=menuitem], [role=menu], [data-no-row-click]"

export function DataTableCards<TData>({
  columns,
  rows,
  renderCell,
  sortable,
  sort,
  onSortChange,
  selectable,
  selectedIds,
  onSelect,
  onRowClick,
  isRowHighlighted,
  expanded,
  loading,
  emptyMessage,
  page,
  pageSize,
  total,
  pageSizeOptions,
  onPageChange,
  onPageSizeChange,
}: DataTableCardsProps<TData>) {
  const [open, setOpen] = useState<Set<string>>(new Set())
  // What identifies the record titles the card, even when a status or code comes first in the table.
  const dataColumns = columns.filter((c) => c.kind === "field")
  const title =
    TITLE_IDS.map((id) => dataColumns.find((c) => c.id === id)).find(Boolean) ??
    dataColumns.find((c) => c.id !== "status" && c.id !== "active") ??
    dataColumns[0]
  const fields = dataColumns.filter((c) => c !== title)
  const compact = columns.filter((c) => c.kind === "compact")
  const actions = columns.find((c) => c.kind === "actions")
  const allSelected = rows.length > 0 && rows.every((r) => selectedIds.has(r.id))
  const sortColumn = sortable.find((c) => c.id === sort?.field)

  function toggleOpen(id: string) {
    setOpen((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  return (
    <div className="space-y-3">
      {(selectable || sortable.length > 0) && (
        <div className="flex items-center gap-2">
          {selectable && (
            <Checkbox
              checked={allSelected}
              indeterminate={!allSelected && rows.some((r) => selectedIds.has(r.id))}
              onCheckedChange={(checked) => onSelect(rows.map((r) => r.id), checked)}
              slotProps={{ input: { "aria-label": "Selecionar todos desta página" } }}
            />
          )}
          {sortable.length > 0 && (
            <>
              <select
                aria-label="Ordenar por"
                className="h-11 min-w-0 flex-1 rounded-lg border bg-background px-2 text-base"
                value={sortColumn?.id ?? ""}
                onChange={(e) => e.target.value && onSortChange({ field: e.target.value, direction: sort?.direction ?? "asc" })}
              >
                <option value="">Ordenar por…</option>
                {sortable.map((c) => (
                  <option key={c.id} value={c.id}>
                    Ordenar por {c.label}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={sort?.direction === "desc" ? "Ordem decrescente: inverter" : "Ordem crescente: inverter"}
                disabled={!sortColumn}
                onClick={() => sort && onSortChange({ field: sort.field, direction: sort.direction === "asc" ? "desc" : "asc" })}
              >
                {sort?.direction === "desc" ? <ArrowDown className="h-4 w-4" /> : <ArrowUp className="h-4 w-4" />}
              </Button>
            </>
          )}
        </div>
      )}

      {loading ? (
        Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-36 w-full rounded-xl" />)
      ) : rows.length === 0 ? (
        <p className="surface p-6 text-center text-sm text-muted-foreground">{emptyMessage}</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((row) => {
            const isOpen = open.has(row.id)
            const shown = isOpen ? fields : fields.slice(0, VISIBLE_FIELDS)
            const detail = expanded?.(row.original)
            return (
              <li
                key={row.id}
                data-row-id={row.id}
                className={cn("surface min-w-0 space-y-2 p-3", isRowHighlighted?.(row.original) && "border-l-4 border-l-primary", onRowClick && "cursor-pointer")}
                onClick={(event) => {
                  if (!onRowClick || (event.target as HTMLElement).closest(INTERACTIVE_SELECTOR)) return
                  // Clicks inside a menu or dialog opened from the card bubble here through React, not the DOM.
                  if (!event.currentTarget.contains(event.target as Node)) return
                  onRowClick(row.original)
                }}
              >
                <div className="flex items-start gap-2">
                  {selectable && (
                    <Checkbox
                      checked={selectedIds.has(row.id)}
                      onCheckedChange={(checked) => onSelect([row.id], checked)}
                      slotProps={{ input: { "aria-label": "Selecionar registro" } }}
                    />
                  )}
                  {compact.map((c) => (
                    <div key={c.id} className="shrink-0">
                      {renderCell(c.id, row)}
                    </div>
                  ))}
                  <div className="min-w-0 flex-1 self-center break-words font-medium [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_.truncate]:max-w-full [&_.truncate]:whitespace-normal [&_.MuiChip-label]:whitespace-normal [&_.MuiChip-root]:h-auto [&_.MuiChip-root]:min-h-6 [&_.MuiChip-root]:max-w-full">{title && renderCell(title.id, row)}</div>
                  {actions && <div className="shrink-0">{renderCell(actions.id, row)}</div>}
                </div>
                <dl className="space-y-1.5 text-sm">
                  {shown.map((c) => (
                    <div key={c.id} className="grid grid-cols-[minmax(0,38%)_minmax(0,1fr)] items-start gap-2">
                      <dt className="text-xs leading-6 text-muted-foreground">{c.label}</dt>
                      <dd className="min-w-0 overflow-hidden break-words [&_.MuiChip-label]:whitespace-normal [&_.MuiChip-root]:h-auto [&_.MuiChip-root]:min-h-6 [&_.MuiChip-root]:max-w-full">{renderCell(c.id, row)}</dd>
                    </div>
                  ))}
                </dl>
                {fields.length > VISIBLE_FIELDS && (
                  <Button type="button" variant="ghost" size="sm" className="w-full" aria-expanded={isOpen} onClick={() => toggleOpen(row.id)}>
                    {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    {isOpen ? "Ver menos" : `Ver mais (${fields.length - VISIBLE_FIELDS})`}
                  </Button>
                )}
                {detail && <div className="min-w-0 overflow-x-auto border-t pt-2">{detail}</div>}
              </li>
            )
          })}
        </ul>
      )}

      <TablePagination
        component="div"
        count={total}
        page={Math.max(0, page)}
        rowsPerPage={pageSize}
        rowsPerPageOptions={pageSizeOptions}
        onPageChange={(_event, next) => onPageChange(next)}
        onRowsPerPageChange={(event) => onPageSizeChange(Number(event.target.value))}
        labelRowsPerPage="Por página"
        labelDisplayedRows={({ from, to, count }) => `${from}–${to} de ${count}`}
        getItemAriaLabel={(type) => ({ first: "Primeira página", last: "Última página", next: "Próxima página", previous: "Página anterior" })[type]}
        showFirstButton
        showLastButton
        sx={{ "& .MuiTablePagination-toolbar": { flexWrap: "wrap", justifyContent: "center", px: 0 }, "& .MuiTablePagination-spacer": { display: "none" } }}
      />
    </div>
  )
}
