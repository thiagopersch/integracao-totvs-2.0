"use client"

// Memoized: the SOAP builder re-renders on every keystroke in its editors; result tables (thousands
// of rows) only re-render when the result changes.

import { memo, useState } from "react"
import TablePagination from "@mui/material/TablePagination"
import { Badge } from "@/components/ui/badge"
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { TableCellValue } from "@/components/shared/table-cell-value"
import type { DataTable } from "@/utils/soap-schema"

interface SoapDataTableViewProps {
  tables: DataTable[]
}

/** Renders an actual ReadView result — same overview-badges + per-table sections layout as
 *  SoapSchemaView (its GetSchema counterpart), just showing real row values under dynamic,
 *  data-driven columns instead of fixed field-metadata columns. */
export const SoapDataTableView = memo(function SoapDataTableView({ tables }: SoapDataTableViewProps) {
  if (!tables.length) {
    return (
      <p className="text-muted-foreground text-sm p-4">
        Nenhum registro retornado — veja a aba XML para o retorno bruto.
      </p>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">
          {tables.length === 1 ? "Tabela encontrada:" : `Tabelas encontradas (${tables.length}):`}
        </span>
        {tables.map((table) => (
          <a key={table.name} href={`#data-table-${table.name}`}>
            <Badge variant="outline" className="cursor-pointer hover:bg-accent">
              {table.name} ({table.rows.length})
            </Badge>
          </a>
        ))}
      </div>

      {tables.map((table) => (
        <DataTableSection key={table.name} table={table} />
      ))}
    </div>
  )
})

const PAGE_SIZE = 25

/** One result table, paginated client-side at PAGE_SIZE rows per page. */
function DataTableSection({ table }: { table: DataTable }) {
  // A new result (new rows array) goes back to the first page.
  const [pageState, setPageState] = useState({ rows: table.rows, page: 0 })
  const lastPage = Math.max(0, Math.ceil(table.rows.length / PAGE_SIZE) - 1)
  const page = pageState.rows === table.rows ? Math.min(pageState.page, lastPage) : 0
  const setPage = (next: number) => setPageState({ rows: table.rows, page: next })

  const offset = page * PAGE_SIZE
  const pageRows = table.rows.slice(offset, offset + PAGE_SIZE)

  return (
    <div id={`data-table-${table.name}`} className="scroll-mt-4 space-y-2">
      <h3 className="font-heading text-sm font-semibold">
        {table.name} <span className="font-normal text-muted-foreground">({table.rows.length} registro(s))</span>
      </h3>
      <ScrollArea className="rounded-lg border border-input">
        <Table>
          <TableHeader>
            <TableRow>
              {table.columns.map((column) => (
                <TableHead key={column} className="font-mono text-xs whitespace-nowrap">
                  {column}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {table.rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={table.columns.length || 1} className="text-center text-sm text-muted-foreground">
                  Não há valor informado para esta tabela
                </TableCell>
              </TableRow>
            ) : (
              pageRows.map((row, index) => (
                <TableRow key={offset + index}>
                  {table.columns.map((column) => (
                    <TableCell key={column} className="font-mono text-xs whitespace-nowrap">
                      <TableCellValue value={row[column] ?? ""} />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
      {table.rows.length > PAGE_SIZE && (
        <TablePagination
          component="div"
          count={table.rows.length}
          page={page}
          onPageChange={(_, next) => setPage(next)}
          rowsPerPage={PAGE_SIZE}
          rowsPerPageOptions={[]}
          showFirstButton
          showLastButton
          labelDisplayedRows={({ from, to, count }) => `${from}–${to} de ${count}`}
        />
      )}
    </div>
  )
}
