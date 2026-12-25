"use client"

import type { ColumnDef } from "@tanstack/react-table"
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { usePathname } from "next/navigation"
import {
  DataGrid,
  ColumnsPanelTrigger,
  FilterPanelTrigger,
  Toolbar,
  ToolbarButton,
  useGridApiRef,
  gridFilteredSortedRowEntriesSelector,
  gridVisibleColumnDefinitionsSelector,
  type GridApi as GridApiCommunity,
  type GridColDef,
  type GridPaginationModel,
  type GridRenderCellParams,
  type GridRowSelectionModel,
  type GridSortModel,
  type GridSortDirection,
} from "@mui/x-data-grid"
import { ptBR } from "@mui/x-data-grid/locales"
import Badge from "@mui/material/Badge"
import Tooltip from "@mui/material/Tooltip"
import { ChevronDown, Columns3, FileDown, FileSpreadsheet, FileText, ListFilter, Trash2, Workflow } from "lucide-react"
import { toast } from "@/lib/toast"
import {
  exportRowsAsCsv,
  exportRowsAsPdf,
  exportRowsAsXlsx,
  type ExportFormat,
  type ExportTable,
} from "@/lib/table-export"
import { useMediaQuery } from "@/hooks/use-media-query"
import { DataTableCards, type CardColumn, type CardRow } from "./data-table-cards"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { FilterPanelCollapse } from "./data-table-filter-panel"
import { DataTableToolbar } from "./data-table-toolbar"
import { ConfirmDialog } from "./confirm-dialog"
import { SavedViewsMenu } from "./saved-views-menu"
import { usePreference } from "@/providers/preferences-provider"
import { screenPath, type TablePreference } from "@/lib/preferences"
import { ContextMenu, ContextMenuTrigger } from "@/components/ui/context-menu"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

/**
 * Optional per-column layout hints (TanStack `meta`), read by the DataGrid adapter below.
 * Cells never wrap: columns default to `minWidth: 140` and are auto-sized to their content (the
 * table scrolls sideways when needed); columns with `width`, `actions` and `compact` ones keep a fixed width.
 */
declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- must match TanStack's generic signature
  interface ColumnMeta<TData, TValue> {
    width?: number
    minWidth?: number
    flex?: number
    align?: "left" | "right" | "center"
    /** Takes the width left on screen instead of being measured from its content (long, truncated text). */
    fill?: boolean
    /** Column that only holds an icon button (e.g. open/close a row): narrow, no sort, menu or export. */
    compact?: boolean
    /** Plain value for columns that only render a cell (badges, links): used by CSV/Excel export and client search. */
    exportValue?: (row: TData) => unknown
  }
}

type SortState = { field: string; direction: "asc" | "desc" }

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100]
/** Page size and ceiling of "export every row" (the grid accepts 100 per page at most). */
const EXPORT_PAGE_SIZE = 100
const EXPORT_ALL_LIMIT = 2000
const LOCALE_TEXT = ptBR.components.MuiDataGrid.defaultProps.localeText
/** Clicks on these never trigger `onRowClick` (actions ⋯, checkbox, links, inputs). */
const INTERACTIVE_SELECTOR =
  "button, a, input, label, select, textarea, [role=checkbox], [role=menuitem], [role=menu], [data-no-row-click]"
const DETAIL_SUFFIX = "::detail"
const ACTIONS_CELL_CLASS = "data-table-actions-cell"
const COMPACT_CELL_CLASS = "data-table-compact-cell"

/** The expandable row renderer goes through context: it changes every render, and rebuilding the
 *  grid columns for it would throw away the auto-sized widths. */
const RenderExpandedContext = createContext<((row: unknown) => React.ReactNode) | undefined>(undefined)

function ExpandedContent({ row }: { row: unknown }) {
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

interface DataTableProps<TData, TValue> {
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
type GridRow<TData> = { __id: string; __index: number; __original: TData; __detail?: boolean }

type AnyColumn<TData> = ColumnDef<TData, unknown> & {
  accessorKey?: string
  accessorFn?: (row: TData, index: number) => unknown
}

function columnId<TData>(col: AnyColumn<TData>): string {
  return col.id ?? String(col.accessorKey ?? "")
}

function readPath(obj: unknown, path: string): unknown {
  let cur = obj
  for (const key of path.split(".")) {
    if (cur == null) return undefined
    cur = (cur as Record<string, unknown>)[key]
  }
  return cur
}

function defaultRowKey(row: unknown, index: number): string {
  const id = (row as { id?: unknown } | null)?.id
  return id == null ? `row-${index}` : String(id)
}

function compareValues(a: unknown, b: unknown): number {
  if (a == null && b == null) return 0
  if (a == null) return -1
  if (b == null) return 1
  if (typeof a === "number" && typeof b === "number") return a - b
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime()
  return String(a).localeCompare(String(b), "pt-BR", { numeric: true, sensitivity: "base" })
}

/** Toolbar rendered inside the grid: the app's search/filter/actions plus the grid's own tools. */
type ToolbarSlotProps = {
  searchable: boolean
  searchPlaceholder: string
  searchDefaultValue: string
  onSearch: (value: string) => void
  toolbarActions?: React.ReactNode
  hasFilterPanel: boolean
  filtersOpen: boolean
  onToggleFilters: () => void
  columnFilters: boolean
  apiRef: React.RefObject<GridApiCommunity | null>
  processActions?: React.ReactNode
  processExportActions?: React.ReactNode
  onExport?: (format: ExportFormat) => void
  onExportAll?: (format: "csv" | "xlsx") => void
  /** The page's filter box, shown between the toolbar row and the column headers while open. */
  filterPanel?: React.ReactNode
  /** Remounts the box's animation after the table was hidden by a route change. */
  filterPanelKey: number
}

function exportFileName() {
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
function collectExportRows(apiRef: React.RefObject<GridApiCommunity | null>) {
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

function plainValue(value: unknown) {
  return value instanceof Date || typeof value === "number" ? value : value == null ? "" : String(value)
}

/** The TanStack column's cell for one row (a minimal `CellContext` shim, shared by grid and cards). */
function renderColumnCell<TData>(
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

const normalized = (value: unknown) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()

type ProcessesMenuProps = Pick<ToolbarSlotProps, "processActions" | "processExportActions" | "onExport"> & {
  /** The rows on screen, as exported by the menu. */
  collect: () => ExportTable | null
  /** Server lists with more than the rows on screen: reads every page before exporting. */
  onExportAll?: (format: "csv" | "xlsx") => void
}

function ProcessesMenu({ collect, processActions, processExportActions, onExport, onExportAll, serverPaged }: ProcessesMenuProps & { serverPaged?: boolean }) {
  const run = (write: (data: ExportTable) => unknown, error: string) => {
    const data = collect()
    if (data) Promise.resolve(write(data)).catch(() => toast.error(error))
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button type="button" variant="outline" size="sm" className="h-9 w-full md:w-auto" />}
      >
        <Workflow className="mr-2 h-4 w-4" /> Processos <ChevronDown className="ml-1 h-4 w-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        <DropdownMenuLabel>{serverPaged && !onExport ? "Exportar (linhas desta página)" : "Exportar"}</DropdownMenuLabel>
        <DropdownMenuItem
          onClick={() =>
            onExport ? onExport("csv") : run((data) => exportRowsAsCsv(data, exportFileName()), "Erro ao exportar CSV")
          }
        >
          <FileText /> Exportar CSV
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => {
            if (onExport) return onExport("xlsx")
            run((data) => exportRowsAsXlsx(data, exportFileName()), "Erro ao exportar Excel")
          }}
        >
          <FileSpreadsheet /> Exportar Excel
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => {
            if (onExport) return onExport("pdf")
            // The page header names the table better than the (app-wide) document title.
            const title = document.querySelector("main h1, h1")?.textContent?.trim() || "Relatório"
            run((data) => exportRowsAsPdf(data, exportFileName(), title), "Erro ao exportar PDF")
          }}
        >
          <FileDown /> Exportar PDF
        </DropdownMenuItem>
        {onExportAll && !onExport && (
          <>
            <DropdownMenuItem onClick={() => onExportAll("csv")}>
              <FileText /> Todas as linhas em CSV
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onExportAll("xlsx")}>
              <FileSpreadsheet /> Todas as linhas em Excel
            </DropdownMenuItem>
          </>
        )}
        {processExportActions}
        {processActions && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Importar</DropdownMenuLabel>
            {processActions}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function DataTableGridToolbar(props: Partial<ToolbarSlotProps>) {
  const p = props as ToolbarSlotProps
  // Below 768px the icon buttons become labelled, full-width buttons.
  const gridButtonClass = "w-full gap-2 rounded-lg border border-border text-sm md:w-auto md:rounded-full md:border-0"
  const gridTools = (
    <div className="flex w-full flex-col items-stretch gap-2 md:w-auto md:flex-row md:items-center md:gap-1">
      <Tooltip title="Colunas">
        <ColumnsPanelTrigger render={<ToolbarButton className={gridButtonClass} />}>
          <Columns3 className="size-4" />
          <span className="md:hidden">Colunas</span>
        </ColumnsPanelTrigger>
      </Tooltip>
      {p.columnFilters && (
        <Tooltip title="Filtros">
          <FilterPanelTrigger
            render={(triggerProps, state) => (
              <ToolbarButton {...triggerProps} color="default" className={cn(triggerProps.className, gridButtonClass)}>
                <Badge badgeContent={state.filterCount} color="primary" variant="dot">
                  <ListFilter className="size-4" />
                </Badge>
                <span className="md:hidden">Filtros</span>
              </ToolbarButton>
            )}
          />
        </Tooltip>
      )}
      <ProcessesMenu
        collect={() => collectExportRows(p.apiRef)}
        serverPaged={!p.columnFilters}
        processActions={p.processActions}
        processExportActions={p.processExportActions}
        onExport={p.onExport}
        onExportAll={p.onExportAll}
      />
    </div>
  )
  return (
    <Toolbar style={{ display: "block", flex: "0 0 auto", minHeight: 0, padding: 8 }}>
      <DataTableToolbar
        searchable={p.searchable}
        searchPlaceholder={p.searchPlaceholder}
        searchDefaultValue={p.searchDefaultValue}
        onSearch={p.onSearch}
        toolbarActions={p.toolbarActions}
        pageSizeSelect={gridTools}
        hasFilterPanel={p.hasFilterPanel}
        filtersOpen={p.filtersOpen}
        onToggleFilters={p.onToggleFilters}
      />
      {p.filterPanel && (
        <FilterPanelCollapse key={p.filterPanelKey} open={p.filtersOpen} className="pt-2">
          {p.filterPanel}
        </FilterPanelCollapse>
      )}
    </Toolbar>
  )
}

export function DataTable<TData, TValue>({
  columns,
  data,
  page = 1,
  pageSize = 10,
  total,
  pageCount,
  onPageChange,
  onPageSizeChange,
  loading = false,
  refreshing = false,
  searchable = true,
  searchPlaceholder = "Buscar...",
  searchDefaultValue = "",
  onSearch,
  toolbarActions,
  processActions,
  processExportActions,
  onExport,
  filterPanel,
  emptyMessage = "Nenhum registro encontrado.",
  onRowClick,
  isRowHighlighted,
  rowContextMenu,
  sort,
  onSortChange,
  sortableColumns,
  bulkDelete,
  bulkActions,
  expandable,
  footer,
}: DataTableProps<TData, TValue>) {
  const apiRef = useGridApiRef()
  // Phones get cards: the grid is many screens wide there.
  const phone = useMediaQuery("(max-width: 767px)")
  const [quickFilter, setQuickFilter] = useState("")
  const manual = !!pageCount
  const serverSort = manual && !!onSortChange
  // Detail rows are interleaved by hand, so a client-data expandable table sorts/paginates its rows itself.
  const selfManaged = !manual && !!expandable
  const selectable = !!(bulkDelete || bulkActions)

  // The filter box starts closed and closes again whenever the route changes. With cacheComponents
  // Next keeps visited pages alive in <Activity>, so leaving and coming back would otherwise show it
  // still open: the layout-effect cleanup runs when the page is hidden (and on a pathname change in
  // a table kept mounted across routes). See next/dist/docs/.../preserving-ui-state.md.
  const pathname = usePathname()
  // Columns shown and rows per page, per user and screen.
  const [tablePreference, setTablePreference] = usePreference<TablePreference>(`table:${screenPath(pathname)}`)
  const hiddenColumns = tablePreference?.hidden
  const columnVisibility = useMemo(
    () => Object.fromEntries((hiddenColumns ?? []).map((field) => [field, false])),
    [hiddenColumns]
  )
  const [filtersOpen, setFiltersOpen] = useState(false)
  // A transition doesn't run on a hidden page, so the box is also remounted (closed) by key.
  const [filterPanelKey, setFilterPanelKey] = useState(0)
  useLayoutEffect(
    () => () => {
      setFiltersOpen(false)
      setFilterPanelKey((k) => k + 1)
    },
    [pathname]
  )
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const [selection, setSelection] = useState<GridRowSelectionModel>({ type: "include", ids: new Set() })
  const [clientPagination, setClientPagination] = useState<GridPaginationModel>({
    page: 0,
    pageSize: tablePreference?.pageSize ?? pageSize,
  })
  // Server lists read the page size from the URL: the preferred one is applied when the URL has none.
  const preferredSize = useRef(tablePreference?.pageSize)
  const applyPreferredSize = useRef(onPageSizeChange)
  useEffect(() => {
    const size = preferredSize.current
    if (!manual || !size || size === pageSize || new URLSearchParams(window.location.search).has("pageSize")) return
    preferredSize.current = undefined
    applyPreferredSize.current?.(size)
  }, [manual, pageSize])
  const [clientSort, setClientSort] = useState<GridSortModel>([])
  const [menuRow, setMenuRow] = useState<TData | null>(null)
  // The row handler runs before the menu trigger's (bubbling): the ref is readable synchronously.
  const menuRowRef = useRef<TData | null>(null)

  const onRowClickRef = useRef(onRowClick)
  useEffect(() => {
    onRowClickRef.current = onRowClick
  })

  const cols = columns as unknown as AnyColumn<TData>[]
  const getters = useMemo(() => {
    const map = new Map<string, (row: TData, index: number) => unknown>()
    for (const col of cols) {
      const id = columnId(col)
      if (col.accessorFn) map.set(id, col.accessorFn)
      else if (col.accessorKey) {
        const key = String(col.accessorKey)
        map.set(id, (row) => readPath(row, key))
      }
    }
    return map
  }, [cols])

  const rowKey = useCallback(
    (row: TData, index: number) => (bulkDelete ? bulkDelete.getId(row) : defaultRowKey(row, index)),
    [bulkDelete]
  )

  // ── Rows ────────────────────────────────────────────────────────────────────
  const baseRows = useMemo<GridRow<TData>[]>(
    () => data.map((original, index) => ({ __id: rowKey(original, index), __index: index, __original: original })),
    [data, rowKey]
  )
  const byId = useMemo(() => new Map(baseRows.map((r) => [r.__id, r])), [baseRows])

  const rows = useMemo<GridRow<TData>[]>(() => {
    if (!expandable) return baseRows
    const withDetails = (list: GridRow<TData>[]) =>
      list.flatMap((r) =>
        expandable.isExpanded(r.__original) ? [r, { ...r, __id: r.__id + DETAIL_SUFFIX, __detail: true }] : [r]
      )
    // Server-paginated tables already receive the sorted page.
    if (!selfManaged) return withDetails(baseRows)
    let list = baseRows
    const s = clientSort[0]
    const getter = s ? getters.get(s.field) : undefined
    if (s && getter) {
      const dir = s.sort === "desc" ? -1 : 1
      list = [...list].sort(
        (a, b) => dir * compareValues(getter(a.__original, a.__index), getter(b.__original, b.__index))
      )
    }
    const start = clientPagination.page * clientPagination.pageSize
    const pageRows = list.slice(start, start + clientPagination.pageSize)
    return withDetails(pageRows)
  }, [selfManaged, expandable, baseRows, clientSort, getters, clientPagination])

  // ── Columns ─────────────────────────────────────────────────────────────────
  // By value: callers pass these as new objects/arrays on every render.
  const isExpandable = !!expandable
  const sortableKey = sortableColumns?.join("|") ?? ""
  const gridColumns = useMemo<GridColDef<GridRow<TData>>[]>(() => {
    const visible = cols.filter((c) => columnId(c) !== "select")
    const detailSpan = visible.length
    const serverSortable = new Set(sortableKey.split("|"))
    return visible.map((col, colIndex) => {
      const id = columnId(col)
      const isActions = id === "actions"
      const getter = getters.get(id)
      const meta = col.meta ?? {}
      const isCompact = !!meta.compact
      const isButtonColumn = isActions || isCompact
      const align = meta.align ?? (isActions ? "right" : isCompact ? "center" : "left")
      const sortable = isButtonColumn ? false : serverSort ? serverSortable.has(id) : col.enableSorting !== false
      const def: GridColDef<GridRow<TData>> = {
        field: id || `col-${colIndex}`,
        headerName: typeof col.header === "string" ? col.header : "",
        sortable,
        filterable: !isButtonColumn && !manual && !selfManaged,
        hideable: !isButtonColumn,
        disableColumnMenu: isButtonColumn,
        ...(isButtonColumn ? { resizable: false } : {}),
        disableExport: isButtonColumn,
        align,
        headerAlign: align,
        // A normal last column (not pinned), so no other column ever scrolls under it.
        ...(isActions ? { cellClassName: ACTIONS_CELL_CLASS, headerClassName: ACTIONS_CELL_CLASS } : {}),
        ...(isCompact ? { cellClassName: COMPACT_CELL_CLASS, headerClassName: COMPACT_CELL_CLASS } : {}),
        // `flex` marks the auto-sized columns (see the autosize effect below).
        ...(isCompact
          ? { width: meta.width ?? 56, minWidth: meta.minWidth ?? 56 }
          : isActions
            ? { width: meta.width ?? 96, minWidth: meta.minWidth ?? 64 }
            : meta.width
              ? { width: meta.width, minWidth: meta.minWidth ?? 60 }
              : { flex: meta.flex ?? 1, minWidth: meta.minWidth ?? 140 }),
        valueGetter: (_value, row) => {
          if (row.__detail) return undefined
          if (getter) return getter(row.__original, row.__index)
          return meta.exportValue?.(row.__original)
        },
        colSpan: (_value, row) => (row.__detail ? (colIndex === 0 ? detailSpan : 1) : 1),
        renderCell: (params: GridRenderCellParams<GridRow<TData>>) => {
          const row = params.row
          if (row.__detail) return colIndex === 0 && isExpandable ? <ExpandedContent row={row.__original} /> : null
          return renderColumnCell(col, getters, { id: row.__id, index: row.__index, original: row.__original })
        },
      }
      if (typeof col.header === "function") {
        const header = col.header
        def.renderHeader = () =>
          // eslint-disable-next-line @typescript-eslint/no-explicit-any -- shim of TanStack's HeaderContext
          (header as (ctx: any) => React.ReactNode)({ column: { id }, header: { id }, table: {} })
      }
      return def
    })
  }, [cols, getters, serverSort, sortableKey, manual, selfManaged, isExpandable])

  // ── Sorting / pagination models ─────────────────────────────────────────────
  // Memoized by value: a new array each render makes the grid publish `sortModelChange`, which
  // resets pagination to the first page (next-page clicks snapped back to page 1). Fields that
  // aren't grid columns (e.g. a default `updatedAt` order) are left out: the grid would strip them
  // and report an empty model, which looked like a user sort change and looped the URL.
  const columnFields = useMemo(() => new Set(gridColumns.map((c) => c.field)), [gridColumns])
  const sortField = sort?.field
  const sortDirection = sort?.direction
  const sortIsColumn = !!sortField && columnFields.has(sortField)
  const serverSortModel = useMemo<GridSortModel>(
    () => (sortIsColumn && sortField ? [{ field: sortField, sort: sortDirection as GridSortDirection }] : []),
    [sortIsColumn, sortField, sortDirection]
  )
  const sortModel: GridSortModel | undefined = serverSort ? serverSortModel : selfManaged ? clientSort : undefined

  const serverPagination = useMemo<GridPaginationModel>(() => ({ page: page - 1, pageSize }), [page, pageSize])
  const paginationModel: GridPaginationModel = manual ? serverPagination : clientPagination

  const handlePagination = useCallback(
    (model: GridPaginationModel) => {
      if (model.pageSize !== (manual ? pageSize : clientPagination.pageSize)) {
        setTablePreference({ hidden: hiddenColumns ?? [], pageSize: model.pageSize })
      }
      if (!manual) {
        setClientPagination(model)
        return
      }
      if (model.pageSize !== pageSize) onPageSizeChange?.(model.pageSize)
      else if (model.page !== page - 1) onPageChange?.(model.page + 1)
    },
    [manual, page, pageSize, onPageChange, onPageSizeChange, clientPagination.pageSize, hiddenColumns, setTablePreference]
  )

  const handleSort = useCallback(
    (model: GridSortModel) => {
      if (serverSort) {
        const next = model[0]
        // Nothing sorted on screen (backend default order on a non-column field): nothing to flip.
        if (!next && !sortIsColumn) return
        // The backend always has an order; clearing the sort just flips back to ascending.
        onSortChange?.(
          next
            ? { field: next.field, direction: next.sort === "desc" ? "desc" : "asc" }
            : { field: sort?.field ?? "", direction: sort?.direction === "asc" ? "desc" : "asc" }
        )
      } else if (selfManaged) setClientSort(model)
    },
    [serverSort, selfManaged, onSortChange, sort, sortIsColumn]
  )

  // ── Column widths ───────────────────────────────────────────────────────────
  // Cells don't wrap, so the columns are measured from what is on screen whenever that changes.
  const autosizeFrame = useRef(0)
  const measuredWidths = useRef(new Map<string, number>())
  // A width dragged by the user stays until other rows are shown.
  const userResized = useRef(false)
  const busy = loading || refreshing
  // Columns sized by the screen (`meta.fill`): never measured nor frozen at a width.
  const fillKey = cols
    .filter((c) => c.meta?.fill)
    .map(columnId)
    .join("|")
  const fillFields = useMemo(() => new Set(fillKey.split("|")), [fillKey])

  const rememberWidths = useCallback(() => {
    for (const column of apiRef.current?.getAllColumns() ?? [])
      measuredWidths.current.set(column.field, column.computedWidth)
  }, [apiRef])

  // Rebuilt columns (e.g. a row was expanded) start over at their default width. Restoring in the
  // same commit avoids a flash and keeps the horizontal scroll where it was.
  useEffect(() => {
    const api = apiRef.current
    if (!api) return
    const autoFields = new Set(
      gridColumns.filter((c) => c.flex != null && !fillFields.has(c.field)).map((c) => c.field)
    )
    const restored = api.getAllColumns().flatMap((column) => {
      const width = autoFields.has(column.field) ? measuredWidths.current.get(column.field) : undefined
      return width ? [{ ...column, width, computedWidth: width, flex: 0 }] : []
    })
    if (restored.length > 0) api.updateColumns(restored)
  }, [apiRef, gridColumns, fillFields])

  const autosize = useCallback(() => {
    cancelAnimationFrame(autosizeFrame.current)
    autosizeFrame.current = requestAnimationFrame(() => {
      if (userResized.current) return
      const fields = gridColumns.filter((c) => c.flex != null && !fillFields.has(c.field)).map((c) => c.field)
      if (fields.length === 0) return
      void apiRef.current
        ?.autosizeColumns({ columns: fields, includeHeaders: true, includeOutliers: true, expand: true })
        .then(rememberWidths)
    })
  }, [apiRef, gridColumns, fillFields, rememberWidths])

  useEffect(() => {
    userResized.current = false
  }, [data, paginationModel])

  useEffect(() => {
    if (!busy) autosize()
    return () => cancelAnimationFrame(autosizeFrame.current)
  }, [autosize, busy, data, paginationModel, clientSort])

  useEffect(() => {
    const api = apiRef.current
    if (!api || busy) return
    const unsubscribe = [
      api.subscribeEvent("sortModelChange", autosize),
      api.subscribeEvent("filterModelChange", autosize),
      api.subscribeEvent("columnVisibilityModelChange", autosize),
      api.subscribeEvent("debouncedResize", autosize),
      api.subscribeEvent("columnResizeStop", () => {
        userResized.current = true
        rememberWidths()
      }),
    ]
    return () => unsubscribe.forEach((off) => off())
  }, [apiRef, autosize, busy, rememberWidths])

  // ── Search ──────────────────────────────────────────────────────────────────
  const handleSearch = useCallback(
    (value: string) => {
      if (onSearch) return onSearch(value)
      setQuickFilter(value)
      setClientPagination((model) => ({ ...model, page: 0 }))
      apiRef.current?.setQuickFilterValues(value.split(/\s+/).filter(Boolean))
    },
    [onSearch, apiRef]
  )
  const toggleFilters = useCallback(() => setFiltersOpen((v) => !v), [])

  // ── Selection ───────────────────────────────────────────────────────────────
  const selectedRows = useMemo(() => {
    const ids = selection.ids
    if (selection.type === "exclude") return baseRows.filter((r) => !ids.has(r.__id)).map((r) => r.__original)
    return [...ids].map((id) => byId.get(String(id))?.__original).filter((r): r is TData => r !== undefined)
  }, [selection, baseRows, byId])
  const selectedCount = selectedRows.length
  const clearSelection = useCallback(() => setSelection({ type: "include", ids: new Set() }), [])

  async function handleBulkDelete() {
    if (!bulkDelete) return
    setBulkDeleting(true)
    try {
      const ids = selectedRows.map((row) => bulkDelete.getId(row))
      const result = await bulkDelete.action(ids)
      if (!result.success) {
        toast.error(result.error || "Erro ao excluir registros selecionados")
        return
      }
      const deletedCount = result.deletedCount ?? ids.length
      const blocked = result.blocked ?? []
      if (deletedCount > 0) toast.success(`${deletedCount} registro(s) excluído(s) com sucesso`)
      if (blocked.length > 0) {
        const labelFor = (id: string) => {
          const row = selectedRows.find((r) => bulkDelete.getId(r) === id)
          return row && bulkDelete.getRowLabel ? bulkDelete.getRowLabel(row) : id
        }
        toast.error(`${blocked.length} registro(s) não puderam ser excluídos`, {
          description: blocked.map((b) => `${labelFor(b.id)}: ${b.reasons}`).join("\n"),
          duration: 10000,
        })
      }
      clearSelection()
      bulkDelete.onSuccess?.()
    } finally {
      setBulkDeleting(false)
      setBulkDeleteOpen(false)
    }
  }

  // ── Row interactions ────────────────────────────────────────────────────────
  const rowFromEvent = useCallback(
    (target: HTMLElement): GridRow<TData> | undefined => {
      const id = target.closest<HTMLElement>(".MuiDataGrid-row")?.dataset.id
      return id ? byId.get(id.replace(DETAIL_SUFFIX, "")) : undefined
    },
    [byId]
  )

  // "Export every row" walks the server pages with the list's own paging, so filters, sort and
  // access rules are exactly the ones on screen, then puts the page size back.
  const exportJob = useRef<{ format: "csv" | "xlsx"; previousSize: number; next: number; headers: string[]; rows: ExportTable["rows"] } | null>(null)
  const collectRef = useRef<() => ExportTable | null>(() => null)
  const [exportTick, setExportTick] = useState(0)
  const canExportAll =
    manual && !!onPageChange && !!onPageSizeChange && (total ?? 0) > data.length && (total ?? 0) <= EXPORT_ALL_LIMIT

  function startExportAll(format: "csv" | "xlsx") {
    exportJob.current = { format, previousSize: pageSize, next: 1, headers: [], rows: [] }
    toast.success("Lendo todas as páginas…")
    onPageSizeChange?.(EXPORT_PAGE_SIZE)
    setExportTick((t) => t + 1)
  }

  useEffect(() => {
    const job = exportJob.current
    if (!job || loading || refreshing || page !== job.next || pageSize !== EXPORT_PAGE_SIZE) return
    // Lets the grid take the new rows before they are read.
    const timer = setTimeout(() => {
      const table = collectRef.current()
      if (table) {
        job.headers = table.headers
        job.rows.push(...table.rows)
      }
      if (table && job.next < (pageCount ?? 1)) {
        job.next += 1
        onPageChange?.(job.next)
        return
      }
      exportJob.current = null
      const result = { headers: job.headers, rows: job.rows }
      const write = job.format === "csv" ? exportRowsAsCsv(result, exportFileName()) : exportRowsAsXlsx(result, exportFileName())
      Promise.resolve(write)
        .then(() => toast.success(`${job.rows.length} linha(s) exportada(s)`))
        .catch(() => toast.error("Erro ao exportar"))
      onPageSizeChange?.(job.previousSize)
    }, 250)
    return () => clearTimeout(timer)
  }, [data, page, pageSize, pageCount, loading, refreshing, exportTick, onPageChange, onPageSizeChange])

  const toolbarProps: ToolbarSlotProps = {
    searchable,
    searchPlaceholder,
    searchDefaultValue,
    onSearch: handleSearch,
    toolbarActions:
      manual && (onSearch || filterPanel) ? (
        <>
          <SavedViewsMenu />
          {toolbarActions}
        </>
      ) : (
        toolbarActions
      ),
    hasFilterPanel: !!filterPanel,
    filtersOpen,
    onToggleFilters: toggleFilters,
    columnFilters: !manual && !selfManaged,
    apiRef,
    processActions,
    processExportActions,
    onExport,
    onExportAll: canExportAll ? startExportAll : undefined,
    filterPanel,
    filterPanelKey,
  }

  // ── Phone cards ─────────────────────────────────────────────────────────────
  const cardColumns: CardColumn[] = cols
    .filter((c) => columnId(c) !== "select")
    .map((c) => {
      const id = columnId(c)
      const label = typeof c.header === "string" && c.header ? c.header : id
      return { id, label, kind: id === "actions" ? "actions" : c.meta?.compact ? "compact" : "field" }
    })
  const columnById = new Map(cols.map((c) => [columnId(c), c]))
  const cardSort = manual
    ? sort
    : clientSort[0]
      ? { field: clientSort[0].field, direction: clientSort[0].sort ?? "asc" }
      : undefined
  const cardSortable = cardColumns.filter(
    (c) => c.kind === "field" && (serverSort ? !!sortableColumns?.includes(c.id) : !manual && getters.has(c.id))
  )

  // Client data: the cards filter, sort and page the rows themselves.
  let cardList = baseRows
  if (phone && !manual) {
    const terms = normalized(quickFilter).split(/\s+/).filter(Boolean)
    if (terms.length > 0) {
      cardList = cardList.filter((r) => {
        const text = normalized(
          cols
            .map((c) => getters.get(columnId(c))?.(r.__original, r.__index) ?? c.meta?.exportValue?.(r.__original))
            .join(" ")
        )
        return terms.every((term) => text.includes(term))
      })
    }
    const getter = clientSort[0] ? getters.get(clientSort[0].field) : undefined
    if (getter) {
      const dir = clientSort[0].sort === "desc" ? -1 : 1
      cardList = [...cardList].sort(
        (a, b) => dir * compareValues(getter(a.__original, a.__index), getter(b.__original, b.__index))
      )
    }
  }
  const cardStart = manual ? 0 : clientPagination.page * clientPagination.pageSize
  const cardRows: CardRow<TData>[] = (
    manual ? cardList : cardList.slice(cardStart, cardStart + clientPagination.pageSize)
  ).map((r) => ({
    id: r.__id,
    index: r.__index,
    original: r.__original,
  }))

  const collectCardRows = (): ExportTable => {
    const exported = cardColumns.filter((c) => c.kind === "field")
    return {
      headers: exported.map((c) => c.label),
      rows: cardList.map((r) =>
        exported.map((c) =>
          plainValue(
            getters.get(c.id)?.(r.__original, r.__index) ?? columnById.get(c.id)?.meta?.exportValue?.(r.__original)
          )
        )
      ),
    }
  }

  useEffect(() => {
    collectRef.current = phone ? collectCardRows : () => collectExportRows(apiRef)
  })

  const selectCards = (ids: string[], selected: boolean) => {
    const next = new Set(selectedRows.map((row, index) => rowKey(row, index)))
    for (const id of ids) {
      if (selected) next.add(id)
      else next.delete(id)
    }
    setSelection({ type: "include", ids: next })
  }

  const cards = (
    <div className="space-y-3">
      <DataTableToolbar
        searchable={searchable}
        searchPlaceholder={searchPlaceholder}
        searchDefaultValue={onSearch ? searchDefaultValue : quickFilter}
        onSearch={handleSearch}
        toolbarActions={toolbarActions}
        pageSizeSelect={
          <ProcessesMenu
            collect={collectCardRows}
            serverPaged={manual}
            processActions={processActions}
            processExportActions={processExportActions}
            onExport={onExport}
            onExportAll={canExportAll ? startExportAll : undefined}
          />
        }
        hasFilterPanel={!!filterPanel}
        filtersOpen={filtersOpen}
        onToggleFilters={toggleFilters}
      />
      {filterPanel && (
        <FilterPanelCollapse key={filterPanelKey} open={filtersOpen}>
          {filterPanel}
        </FilterPanelCollapse>
      )}
      <DataTableCards<TData>
        columns={cardColumns}
        rows={cardRows}
        renderCell={(id, row) => {
          const col = columnById.get(id)
          return col ? renderColumnCell(col, getters, row) : null
        }}
        sortable={cardSortable}
        sort={cardSort}
        onSortChange={(next) =>
          serverSort ? onSortChange?.(next) : setClientSort([{ field: next.field, sort: next.direction }])
        }
        selectable={selectable}
        selectedIds={new Set(selectedRows.map((row, index) => rowKey(row, index)))}
        onSelect={selectCards}
        onRowClick={onRowClick}
        isRowHighlighted={isRowHighlighted}
        expanded={
          expandable ? (row) => (expandable.isExpanded(row) ? expandable.renderExpanded(row) : null) : undefined
        }
        loading={loading || refreshing}
        emptyMessage={emptyMessage}
        page={paginationModel.page}
        pageSize={paginationModel.pageSize}
        total={manual ? (total ?? data.length) : cardList.length}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        onPageChange={(next) => handlePagination({ ...paginationModel, page: next })}
        onPageSizeChange={(size) => handlePagination({ page: 0, pageSize: size })}
      />
    </div>
  )

  const grid = (
    <DataGrid<GridRow<TData>>
      apiRef={apiRef}
      rows={rows}
      columns={gridColumns}
      getRowId={(r) => r.__id}
      localeText={{ ...LOCALE_TEXT, noRowsLabel: emptyMessage, noResultsOverlayLabel: emptyMessage }}
      loading={loading || refreshing}
      showToolbar
      slots={{ toolbar: DataTableGridToolbar as never }}
      slotProps={{
        toolbar: toolbarProps as never,
        loadingOverlay: { variant: "skeleton", noRowsVariant: "skeleton" },
        pagination: { showFirstButton: true, showLastButton: true },
        row: {
          onContextMenu: rowContextMenu
            ? (event: React.MouseEvent<HTMLElement>) => {
                menuRowRef.current = rowFromEvent(event.currentTarget)?.__original ?? null
                setMenuRow(menuRowRef.current)
              }
            : undefined,
        },
      }}
      columnVisibilityModel={columnVisibility}
      onColumnVisibilityModelChange={(model) =>
        setTablePreference({
          hidden: Object.keys(model).filter((field) => model[field] === false),
          pageSize: tablePreference?.pageSize,
        })
      }
      // Pagination
      pagination
      paginationMode={manual || selfManaged ? "server" : "client"}
      rowCount={manual ? (total ?? data.length) : selfManaged ? data.length : undefined}
      paginationModel={paginationModel}
      onPaginationModelChange={handlePagination}
      pageSizeOptions={PAGE_SIZE_OPTIONS}
      // Sorting / filtering
      sortingMode={serverSort || selfManaged ? "server" : "client"}
      sortModel={sortModel}
      onSortModelChange={handleSort}
      filterMode="client"
      disableColumnFilter={manual || selfManaged}
      // Selection
      checkboxSelection={selectable}
      keepNonExistentRowsSelected={manual}
      rowSelectionModel={selection}
      onRowSelectionModelChange={setSelection}
      isRowSelectable={(p) => !p.row.__detail}
      disableRowSelectionOnClick
      // Layout
      // The grid is always as tall as its rows (no fixed-height parent anywhere). Without this, a table mounted in
      // a collapsed tab panel (height 0) makes MUI X log "parent DOM element of the Data Grid has an empty height".
      autoHeight
      getRowHeight={() => "auto"}
      getRowClassName={(p) =>
        p.row.__detail
          ? "data-table-detail-row"
          : [
              onRowClick ? "data-table-clickable-row" : "",
              isRowHighlighted?.(p.row.__original) ? "data-table-highlight-row" : "",
            ]
              .filter(Boolean)
              .join(" ")
      }
      onRowClick={(params, event) => {
        if (params.row.__detail || !onRowClickRef.current) return
        if ((event.target as HTMLElement).closest(INTERACTIVE_SELECTOR)) return
        onRowClickRef.current(params.row.__original)
      }}
      disableVirtualization={!!expandable}
      // Render every column (tables have ~12), so horizontal scrolling never shows blank cells.
      columnBufferPx={4000}
      // No room reserved for scrollbars: they're hidden below, the rows still scroll (wheel, trackpad, touch, keys).
      scrollbarSize={0}
      sx={{
        border: 1,
        borderColor: "divider",
        borderRadius: 3,
        bgcolor: "background.paper",
        "--DataGrid-containerBackground": "transparent",
        "& .MuiDataGrid-columnHeaderTitle": {
          fontSize: "0.7rem",
          fontWeight: 600,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          color: "text.secondary",
        },
        "& .MuiDataGrid-cell": { py: 1, display: "flex", alignItems: "center" },
        // Auto row height makes the grid wrap cell text: keep every value on one line.
        "& .MuiDataGrid-row--dynamicHeight > .MuiDataGrid-cell": { whiteSpace: "nowrap" },
        // Gives the detail row the visible width (`cqw`), whatever the columns add up to.
        "& .MuiDataGrid-virtualScroller": {
          containerType: "inline-size",
          scrollbarWidth: "none",
          "&::-webkit-scrollbar": { display: "none" },
        },
        // The detail row does wrap; `clip` (not `hidden`) lets its content stick to the visible area.
        "& .data-table-detail-row > .MuiDataGrid-cell": { whiteSpace: "normal", overflow: "clip" },
        // The detail spans every column: it must not count when measuring the first one.
        "&.MuiDataGrid-autosizing .data-table-detail-row > .MuiDataGrid-cell": { display: "none" },
        "& .MuiDataGrid-cell:focus, & .MuiDataGrid-cell:focus-within, & .MuiDataGrid-columnHeader:focus, & .MuiDataGrid-columnHeader:focus-within":
          { outline: "none" },
        "& .data-table-clickable-row": { cursor: "pointer" },
        // Every cell value that opens a tooltip gets a dotted underline, so the user knows there is more to see.
        // (Badges draw their own text box, so their label needs the underline too.)
        "& .MuiDataGrid-cell [data-slot='tooltip-trigger'], & .MuiDataGrid-cell [data-slot='tooltip-trigger'] .MuiChip-label":
          {
            textDecorationLine: "underline",
            textDecorationStyle: "dotted",
            // 1px dots are barely visible on screen.
            textDecorationThickness: "2px",
            textUnderlineOffset: "4px",
          },
        // A badge label clips its overflow: a 4px offset would hide the line.
        "& .MuiDataGrid-cell [data-slot='tooltip-trigger'] .MuiChip-label": { textUnderlineOffset: "2px" },
        "& .data-table-highlight-row": {
          bgcolor: "rgba(var(--mui-palette-info-mainChannel) / 0.08)",
          boxShadow: "inset 3px 0 0 var(--mui-palette-info-main)",
          "&:hover": { bgcolor: "rgba(var(--mui-palette-info-mainChannel) / 0.14)" },
        },
        "& .data-table-detail-row, & .data-table-detail-row:hover": { bgcolor: "action.hover" },
        // Actions column: a thin divider, plus a soft shadow on the hovered row only.
        [`& .${ACTIONS_CELL_CLASS}`]: (theme) => ({
          boxShadow: `inset 1px 0 0 ${theme.palette.divider}`,
          transition: "box-shadow 150ms ease",
        }),
        [`& .MuiDataGrid-row:hover .${ACTIONS_CELL_CLASS}`]: (theme) => ({
          boxShadow: `inset 1px 0 0 ${theme.palette.divider}, -6px 0 8px -6px rgba(0, 0, 0, ${theme.palette.mode === "dark" ? 0.5 : 0.14})`,
        }),
        // It's the last column and isn't resizable: its separator would stick out and add a few
        // pixels of horizontal scroll.
        [`& .MuiDataGrid-columnHeader.${ACTIONS_CELL_CLASS} .MuiDataGrid-columnSeparator, & .MuiDataGrid-columnHeader.${COMPACT_CELL_CLASS} .MuiDataGrid-columnSeparator`]:
          { display: "none" },
        [`& .MuiDataGrid-row:hover .${ACTIONS_CELL_CLASS} button`]: { bgcolor: "action.hover" },
        "& .MuiTablePagination-actions .MuiIconButton-root": { width: 32, height: 32, borderRadius: "50%" },
        "& .MuiDataGrid-scrollbar, & .MuiDataGrid-scrollbarFiller": { display: "none" },
      }}
    />
  )

  return (
    <RenderExpandedContext.Provider
      value={expandable?.renderExpanded as ((row: unknown) => React.ReactNode) | undefined}
    >
      <div className="space-y-4">
        {selectable && selectedCount > 0 && (
          <div className="flex flex-col gap-2 rounded-lg bg-destructive/8 px-4 py-2 md:flex-row md:items-center md:justify-between">
            <span className="text-sm text-muted-foreground">{selectedCount} registro(s) selecionado(s)</span>
            <div className="grid grid-cols-2 gap-2 max-md:*:w-full max-md:*:min-w-0 max-md:[&>:last-child:nth-child(odd)]:col-span-2 md:flex md:flex-row md:items-center">
              {bulkActions?.(selectedRows, clearSelection)}
              {bulkDelete && (
                <Button type="button" variant="destructive" size="sm" onClick={() => setBulkDeleteOpen(true)}>
                  <Trash2 className="mr-2 h-4 w-4" /> Excluir selecionados
                </Button>
              )}
            </div>
          </div>
        )}
        <div aria-busy={refreshing || loading || undefined} className="flex flex-col">
          {rowContextMenu ? (
            <ContextMenu
              onOpenChange={(open, details) => {
                if (open && !menuRowRef.current) details.cancel()
                if (!open) {
                  menuRowRef.current = null
                  setMenuRow(null)
                }
              }}
            >
              <ContextMenuTrigger
                render={
                  <div
                    onContextMenuCapture={
                      phone
                        ? (event: React.MouseEvent<HTMLElement>) => {
                            const id = (event.target as HTMLElement).closest<HTMLElement>("[data-row-id]")?.dataset
                              .rowId
                            menuRowRef.current = (id ? byId.get(id)?.__original : null) ?? null
                            setMenuRow(menuRowRef.current)
                          }
                        : undefined
                    }
                  />
                }
              >
                {phone ? cards : grid}
              </ContextMenuTrigger>
              {menuRow && rowContextMenu(menuRow)}
            </ContextMenu>
          ) : phone ? (
            cards
          ) : (
            grid
          )}
        </div>
        {footer}
        {bulkDelete && (
          <ConfirmDialog
            open={bulkDeleteOpen}
            onOpenChange={setBulkDeleteOpen}
            title={bulkDelete.confirmTitle ?? "Excluir registros selecionados"}
            description={
              bulkDelete.confirmDescription?.(selectedCount) ??
              `Tem certeza que deseja excluir ${selectedCount} registro(s) selecionado(s)? Registros vinculados a outros cadastros não serão excluídos.`
            }
            confirmLabel="Excluir"
            loadingLabel="Excluindo..."
            variant="destructive"
            loading={bulkDeleting}
            onConfirm={handleBulkDelete}
          >
            {bulkDeleteOpen && bulkDelete.confirmContent?.(selectedRows)}
          </ConfirmDialog>
        )}
      </div>
    </RenderExpandedContext.Provider>
  )
}
