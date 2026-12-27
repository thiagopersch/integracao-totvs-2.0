"use client"

import {
ColumnsPanelTrigger,
FilterPanelTrigger,
Toolbar,
ToolbarButton,type GridApi as GridApiCommunity
} from "@mui/x-data-grid"
import Badge from "@mui/material/Badge"
import Tooltip from "@mui/material/Tooltip"
import { ChevronDown,Columns3,FileDown,FileSpreadsheet,FileText,ListFilter,Workflow } from "lucide-react"
import { toast } from "@/lib/toast"
import {
exportRowsAsCsv,
exportRowsAsPdf,
exportRowsAsXlsx,
type ExportFormat,
type ExportTable,
} from "@/lib/table-export"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { FilterPanelCollapse } from "./data-table-filter-panel"
import { DataTableToolbar } from "./data-table-toolbar"
import {
DropdownMenu,
DropdownMenuContent,
DropdownMenuItem,
DropdownMenuLabel,
DropdownMenuSeparator,
DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { exportFileName,collectExportRows } from "@/components/shared/data-table-utils"

/** Toolbar rendered inside the grid: the app's search/filter/actions plus the grid's own tools. */
export type ToolbarSlotProps = {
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

export type ProcessesMenuProps = Pick<ToolbarSlotProps, "processActions" | "processExportActions" | "onExport"> & {
  /** The rows on screen, as exported by the menu. */
  collect: () => ExportTable | null
  /** Server lists with more than the rows on screen: reads every page before exporting. */
  onExportAll?: (format: "csv" | "xlsx") => void
}

export function ProcessesMenu({ collect, processActions, processExportActions, onExport, onExportAll, serverPaged }: ProcessesMenuProps & { serverPaged?: boolean }) {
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

export function DataTableGridToolbar(props: Partial<ToolbarSlotProps>) {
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
