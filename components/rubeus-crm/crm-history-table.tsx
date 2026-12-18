"use client"

import { useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { ColorBadge } from "@/components/shared/color-badge"
import { DataTable } from "@/components/shared/data-table"
import { DataTableFilterPanel } from "@/components/shared/data-table-filter-panel"
import { PageHeader } from "@/components/shared/page-header"
import { Field, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useUrlParams } from "@/hooks/use-url-params"
import type { PaginationMeta } from "@/types/common"
import { formatDate } from "@/utils/format"

export interface HistoryRow {
  id: string
  userName: string
  mode: string
  /** Already masked when it was recorded. */
  criteria: string
  resultCount: number | null
  success: boolean
  errorKind: string | null
  durationMs: number | null
  createdAt: string
  clientId: string
  clientName: string
  linkCrm: string | null
}

const MODES: Record<string, string> = {
  SEARCH: "Busca de contatos",
  CONTACT: "Ficha do contato",
  EVENTS: "Eventos",
  OPPORTUNITY: "Oportunidade",
  REQUEST: "Requisição manual",
}
const SORTABLE = ["createdAt", "userName", "mode", "resultCount", "durationMs", "success"]
const ALL = "all"

interface Props {
  data: HistoryRow[]
  meta: PaginationMeta
  clients: { id: string; name: string; color: string }[]
}

export function CrmHistoryTable({ data, meta, clients }: Props) {
  const { searchParams, pushParams, isPending } = useUrlParams()
  const [clientId, setClientId] = useState(searchParams.get("clientId") ?? "")
  const [mode, setMode] = useState(searchParams.get("mode") ?? "")
  const [status, setStatus] = useState(searchParams.get("status") ?? "")
  const sortParam = searchParams.get("sort")
  const sort = sortParam ? { field: sortParam.split(":")[0], direction: (sortParam.split(":")[1] as "asc" | "desc") ?? "desc" } : { field: "createdAt", direction: "desc" as const }

  const columns = useMemo<ColumnDef<HistoryRow>[]>(
    () => [
      { accessorKey: "createdAt", header: "Data e hora", meta: { minWidth: 160, exportValue: (r) => formatDate(r.createdAt) }, cell: ({ row }) => <span className="text-sm">{formatDate(row.original.createdAt)}</span> },
      { accessorKey: "userName", header: "Usuário", meta: { flex: 1, minWidth: 140, exportValue: (r) => r.userName } },
      {
        id: "client",
        header: "Cliente / CRM",
        enableSorting: false,
        meta: { flex: 2, minWidth: 220, exportValue: (r) => `${r.clientName} ${r.linkCrm ?? ""}` },
        cell: ({ row }) => (
          <div className="min-w-0 py-1">
            <div className="truncate font-medium">{row.original.clientName}</div>
            <div className="truncate text-xs text-muted-foreground">{row.original.linkCrm ?? "—"}</div>
          </div>
        ),
      },
      { accessorKey: "mode", header: "Tipo", meta: { minWidth: 150, exportValue: (r) => MODES[r.mode] ?? r.mode }, cell: ({ row }) => MODES[row.original.mode] ?? row.original.mode },
      { id: "criteria", header: "Consulta (mascarada)", enableSorting: false, meta: { flex: 2, minWidth: 200, exportValue: (r) => r.criteria }, cell: ({ row }) => <span className="block truncate font-mono text-xs" title={row.original.criteria}>{row.original.criteria}</span> },
      { accessorKey: "resultCount", header: "Resultados", meta: { width: 110, minWidth: 100, flex: 0, exportValue: (r) => String(r.resultCount ?? "") }, cell: ({ row }) => row.original.resultCount ?? "—" },
      { accessorKey: "durationMs", header: "Duração", meta: { width: 100, minWidth: 90, flex: 0, exportValue: (r) => String(r.durationMs ?? "") }, cell: ({ row }) => (row.original.durationMs != null ? `${(row.original.durationMs / 1000).toFixed(1)} s` : "—") },
      {
        accessorKey: "success",
        header: "Resultado",
        meta: { width: 120, minWidth: 110, flex: 0, exportValue: (r) => (r.success ? "OK" : `Falha${r.errorKind ? ` (${r.errorKind})` : ""}`) },
        cell: ({ row }) => <ColorBadge label={row.original.success ? "OK" : "Falha"} color={row.original.success ? "#22c55e" : "#ef4444"} />,
      },
    ],
    []
  )

  const clientItems = [{ value: ALL, label: "Todos os clientes" }, ...clients.map((c) => ({ value: c.id, label: <ColorBadge label={c.name} color={c.color} solid className="max-w-full" /> }))]
  const modeItems = [{ value: ALL, label: "Todos os tipos" }, ...Object.entries(MODES).map(([value, label]) => ({ value, label }))]
  const statusItems = [
    { value: ALL, label: "Todos" },
    { value: "ok", label: "Somente OK" },
    { value: "error", label: "Somente falhas" },
  ]

  const select = (label: string, items: { value: string; label: React.ReactNode }[], value: string, set: (v: string) => void) => (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Select items={items} value={value || ALL} onValueChange={(v) => set(!v || v === ALL ? "" : v)}>
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((i) => (
            <SelectItem key={i.value} value={i.value}>
              {i.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )

  return (
    <>
      <PageHeader title="Histórico de consultas CRM" description="Toda consulta feita ao CRM Rubeus: quem, quando, em qual cliente/CRM e o quê. CPF, e-mail e telefone aparecem mascarados." />
      <DataTable
        refreshing={isPending}
        columns={columns}
        data={data}
        page={meta.page}
        pageSize={meta.pageSize}
        total={meta.total}
        pageCount={meta.totalPages}
        onPageChange={(p) => pushParams({ page: p })}
        onPageSizeChange={(ps) => pushParams({ pageSize: ps, page: 1 })}
        searchPlaceholder="Buscar por usuário..."
        searchDefaultValue={searchParams.get("search") ?? ""}
        onSearch={(v) => pushParams({ search: v || undefined, page: 1 })}
        emptyMessage="Nenhuma consulta registrada."
        filterPanel={
          <DataTableFilterPanel
            onApply={() => pushParams({ clientId: clientId || undefined, mode: mode || undefined, status: status || undefined, page: 1 })}
            onClear={() => {
              setClientId("")
              setMode("")
              setStatus("")
              pushParams({ clientId: undefined, mode: undefined, status: undefined, page: 1 })
            }}
          >
            {select("Cliente", clientItems, clientId, setClientId)}
            {select("Tipo", modeItems, mode, setMode)}
            {select("Resultado", statusItems, status, setStatus)}
          </DataTableFilterPanel>
        }
        sort={sort}
        onSortChange={(next) => pushParams({ sort: `${next.field}:${next.direction}`, page: 1 })}
        sortableColumns={SORTABLE}
      />
    </>
  )
}
