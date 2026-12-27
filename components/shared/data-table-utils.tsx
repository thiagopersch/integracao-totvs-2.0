"use client"

import type { ColumnDef } from "@tanstack/react-table"
import { createContext,useContext } from "react"
import {
gridFilteredSortedRowEntriesSelector,
gridVisibleColumnDefinitionsSelector,
type GridApi as GridApiCommunity
} from "@mui/x-data-grid"
import { ptBR } from "@mui/x-data-grid/locales"
import {
type ExportFormat
} from "@/lib/table-export"

export type SortState = { field: string; direction: "asc" | "desc" }

export const PAGE_SIZE_OPTIONS = [10, 25, 50, 100]

/** Page size and ceiling of "export every row" (the grid accepts 100 per page at most). */
export const EXPORT_PAGE_SIZE = 100

export const EXPORT_ALL_LIMIT = 2000

export const LOCALE_TEXT = ptBR.components.MuiDataGrid.defaultProps.localeText

/** Clicks on these never trigger `onRowClick` (actions ⋯, checkbox, links, inputs). */
export const INTERACTIVE_SELECTOR =
  "button, a, input, label, select, textarea, [role=checkbox], [role=menuitem], [role=menu], [data-no-row-click]"

export const DETAIL_SUFFIX = "::detail"

export const ACTIONS_CELL_CLASS = "data-table-actions-cell"

export const COMPACT_CELL_CLASS = "data-table-compact-cell"

/** The expandable row renderer goes through context: it changes every render, and rebuilding the
 *  grid columns for it would throw away the auto-sized widths. */
export const RenderExpandedContext = createContext<((row: unknown) => React.ReactNode) | undefined>(undefined)

export function ExpandedContent({ row }: { row: unknown }) {
  const renderExpanded = useContext(RenderExpandedContext)
  // Pinned to the visible width, so a table wider than the screen doesn't push the detail out of view.
  return <div className="sticky left-2.5 w-[calc(100cqw-1.25rem)] py-2">{renderExpanded?.(row)}</div>
}

export interface BulkDeleteActionResult {
  success: boolean
  error?: string
  deletedCount?: number
  /** Rows the server refused to delete because another registry still references them, with a human-readable reason. */
  blocked?: { id: string; reasons: string }[]
}

export interface BulkDeleteConfig<TData> {
  getId: (row: TData) => string
  action: (ids: string[]) => Promise<BulkDeleteActionResult>
  /** Used to name blocked rows in the error toast; falls back to the row id. */
  getRowLabel?: (row: TData) => string
  confirmTitle?: string
  confirmDescription?: (count: number) => string
  /** Extra content inside the confirm dialog (e.g. what the selected rows are linked to). */
  confirmContent?: (rows: TData[]) => React.ReactNode
  /** Called after the delete call settles (success or partial), e.g. router.refresh(). */
  onSuccess?: () => void
}

export interface ExpandableConfig<TData> {
  isExpanded: (row: TData) => boolean
  /** Rendered as a full-width row directly below the matching row when `isExpanded` is true. */
  renderExpanded: (row: TData) => React.ReactNode
}

export interface DataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[]
  data: TData[]
  page?: number
  pageSize?: number
  total?: number
  pageCount?: number
  onPageChange?: (page: number) => void
  onPageSizeChange?: (pageSize: number) => void
  loading?: boolean
  /** New data is being fetched for rows already on screen: the grid shows its skeleton overlay. */
  refreshing?: boolean
  searchable?: boolean
  searchPlaceholder?: string
  searchDefaultValue?: string
  /** Server search. Without it, the search box drives the grid's own quick filter (client data). */
  onSearch?: (value: string) => void
  toolbarActions?: React.ReactNode
  /** Extra `DropdownMenuItem`s (e.g. imports) shown in the toolbar's "Processos" menu under "Importar". */
  processActions?: React.ReactNode
  /** Extra `DropdownMenuItem`s (e.g. a page-specific report) shown in the "Processos" menu after CSV/Excel/PDF. */
  processExportActions?: React.ReactNode
  /** Takes over the menu's CSV/Excel/PDF items (e.g. to ask which fields to export); without it the grid exports its visible columns. */
  onExport?: (format: ExportFormat) => void
  filterPanel?: React.ReactNode
  emptyMessage?: string
  onRowClick?: (row: TData) => void
  /** Highlights rows (tinted background + left accent), e.g. records already stored elsewhere. */
  isRowHighlighted?: (row: TData) => boolean
  /** Right-click menu of a row: returns a `ContextMenuContent`. */
  rowContextMenu?: (row: TData) => React.ReactNode
  /** Server-driven sort (backend orderBy). */
  sort?: SortState
  onSortChange?: (sort: SortState) => void
  /** With `onSortChange`: the columns the backend can order by. Ignored for client data (every column sorts). */
  sortableColumns?: string[]
  /** Enables the "excluir selecionados" flow: checkbox selection, confirm dialog and blocked-row reporting. */
  bulkDelete?: BulkDeleteConfig<TData>
  /** Extra buttons in the selection bar (e.g. bulk edit); `clearSelection` unselects every row. */
  bulkActions?: (rows: TData[], clearSelection: () => void) => React.ReactNode
  /** Renders a full-width detail row below a given row (e.g. child records). */
  expandable?: ExpandableConfig<TData>
  /** Optional slot rendered below the table (e.g. totals/summary). */
  footer?: React.ReactNode
}

/** Internal grid row: the caller's object plus a stable id and its position in `data`. */
export type GridRow<TData> = { __id: string; __index: number; __original: TData; __detail?: boolean }

export type AnyColumn<TData> = ColumnDef<TData, unknown> & {
  accessorKey?: string
  accessorFn?: (row: TData, index: number) => unknown
}

export function columnId<TData>(col: AnyColumn<TData>): string {
  return col.id ?? String(col.accessorKey ?? "")
}

export function readPath(obj: unknown, path: string): unknown {
  let cur = obj
  for (const key of path.split(".")) {
    if (cur == null) return undefined
    cur = (cur as Record<string, unknown>)[key]
  }
  return cur
}

export function defaultRowKey(row: unknown, index: number): string {
  const id = (row as { id?: unknown } | null)?.id
  return id == null ? `row-${index}` : String(id)
}

export function compareValues(a: unknown, b: unknown): number {
  if (a == null && b == null) return 0
  if (a == null) return -1
  if (b == null) return 1
  if (typeof a === "number" && typeof b === "number") return a - b
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime()
  return String(a).localeCompare(String(b), "pt-BR", { numeric: true, sensitivity: "base" })
}

export function exportFileName() {
  // e.g. /operations/demands → "operations-demands-2026-11-22"
  const path = typeof window === "undefined" ? "" : window.location.pathname
  const base = path
    .split("/")
    .filter(Boolean)
    .join("-")
    .replace(/[^\w-]+/g, "-")
  return `${base || "export"}-${new Date().toISOString().slice(0, 10)}`
}

/** The grid's visible columns and filtered/sorted rows (formatted values), as shown on screen. */
export function collectExportRows(apiRef: React.RefObject<GridApiCommunity | null>) {
  const api = apiRef.current
  if (!api) return null
  const columns = gridVisibleColumnDefinitionsSelector(apiRef as React.RefObject<GridApiCommunity>).filter(
    (c) => !c.disableExport && c.field !== "__check__"
  )
  const entries = gridFilteredSortedRowEntriesSelector(apiRef as React.RefObject<GridApiCommunity>).filter(
    (e) => !(e.model as { __detail?: boolean }).__detail
  )
  const headers = columns.map((c) => c.headerName || c.field)
  const rows = entries.map((entry) =>
    columns.map((col) => {
      const value = api.getRowFormattedValue(entry.model, col)
      return value instanceof Date ? value : value == null ? "" : typeof value === "object" ? String(value) : value
    })
  )
  return { headers, rows }
}

export function plainValue(value: unknown) {
  return value instanceof Date || typeof value === "number" ? value : value == null ? "" : String(value)
}

/** The TanStack column's cell for one row (a minimal `CellContext` shim, shared by grid and cards). */
export function renderColumnCell<TData>(
  col: AnyColumn<TData>,
  getters: Map<string, (row: TData, index: number) => unknown>,
  row: { id: string; index: number; original: TData }
): React.ReactNode {
  const id = columnId(col)
  const getValue = () => getters.get(id)?.(row.original, row.index) ?? col.meta?.exportValue?.(row.original)
  if (col.cell == null) {
    const value = getValue()
    return value == null ? "" : String(value)
  }
  if (typeof col.cell !== "function") return col.cell
  // Callers read `row.original` / `row.getValue(key)`.
  const ctx = {
    getValue,
    renderValue: getValue,
    row: {
      id: row.id,
      index: row.index,
      original: row.original,
      getValue: (key: string) => getters.get(key)?.(row.original, row.index),
    },
    column: { id },
    cell: { id: `${row.id}_${id}` },
    table: {},
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- shim of TanStack's CellContext
  return (col.cell as (ctx: any) => React.ReactNode)(ctx)
}

export const normalized = (value: unknown) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
