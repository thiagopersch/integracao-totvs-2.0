"use client"

import { useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { DataTable } from "@/components/shared/data-table"
import { TruncatedText } from "@/components/shared/truncated-text"
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useUrlParams } from "@/hooks/use-url-params"
import type { OrganizationRow } from "@/services/organization-data.service"
import type { PaginationMeta } from "@/types/common"

export function FieldList({ values }: { values: Record<string, string> }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 md:grid-cols-2">
      {Object.entries(values).map(([name, value]) => (
        <div key={name} className="min-w-0">
          <dt className="font-mono text-xs text-muted-foreground">{name}</dt>
          <dd className="max-h-48 overflow-auto text-sm break-words whitespace-pre-wrap">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function OrganizationRecords({
  label,
  columns,
  sortable,
  rows,
  meta,
}: {
  label: string
  columns: string[]
  sortable: string[]
  rows: OrganizationRow[]
  meta: PaginationMeta
}) {
  const { searchParams, isPending, pushParams } = useUrlParams()
  const [open, setOpen] = useState<OrganizationRow | null>(null)
  const [field, direction] = (searchParams.get("sort") ?? "").split(":")

  const tableColumns: ColumnDef<OrganizationRow>[] = columns.map((name) => ({
    id: name,
    accessorFn: (row) => row.values[name],
    header: name,
    cell: ({ row }) => <TruncatedText text={row.original.values[name].slice(0, 200)} />,
  }))

  return (
    <>
      <DataTable
        refreshing={isPending}
        columns={tableColumns}
        data={rows}
        page={meta.page}
        pageSize={meta.pageSize}
        total={meta.total}
        pageCount={meta.totalPages}
        onPageChange={(p) => pushParams({ page: p })}
        onPageSizeChange={(ps) => pushParams({ pageSize: ps, page: 1 })}
        searchPlaceholder="Buscar nos campos de texto..."
        searchDefaultValue={searchParams.get("search") ?? ""}
        onSearch={(v) => pushParams({ search: v || undefined, page: 1 })}
        sort={field ? { field, direction: direction as "asc" | "desc" } : undefined}
        onSortChange={(s) => pushParams({ sort: `${s.field}:${s.direction}`, page: 1 })}
        sortableColumns={sortable}
        onRowClick={setOpen}
      />
      <Dialog open={!!open} onOpenChange={(next) => !next && setOpen(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{label}</DialogTitle>
          </DialogHeader>
          <DialogBody>{open && <FieldList values={open.values} />}</DialogBody>
        </DialogContent>
      </Dialog>
    </>
  )
}
