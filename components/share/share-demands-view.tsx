"use client"

import { useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { BadgeList } from "@/components/shared/badge-list"
import { ColorBadge } from "@/components/shared/color-badge"
import { DataTable } from "@/components/shared/data-table"
import { DataTableFilterPanel } from "@/components/shared/data-table-filter-panel"
import { DateCell } from "@/components/shared/date-cell"
import { TruncatedText } from "@/components/shared/truncated-text"
import { DateRangePicker, type DateRange } from "@/components/ui/date-range-picker"
import { Label } from "@/components/ui/label"
import { MultiSelect } from "@/components/ui/multi-select"
import type { ShareDemandRow } from "@/lib/share/projections"
import { formatDateOnly } from "@/utils/format"

const STATUS_LABELS: Record<string, string> = { PENDING: "Pendente", IN_PROGRESS: "Em Andamento", COMPLETED: "Concluída", CANCELLED: "Cancelada" }
const STATUS_COLORS: Record<string, string> = { PENDING: "#f97316", IN_PROGRESS: "#3b82f6", COMPLETED: "#22c55e", CANCELLED: "#ef4444" }
const PRIORITY_LABELS: Record<string, string> = { LOW: "Baixa", MEDIUM: "Média", HIGH: "Alta", URGENT: "Urgente" }
const PRIORITY_COLORS: Record<string, string> = { LOW: "#22c55e", MEDIUM: "#3b82f6", HIGH: "#f97316", URGENT: "#ef4444" }

const hours = (minutes: number) => (minutes / 60).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

type Filters = { status: string[]; priority: string[]; branch: string[]; analyst: string[]; range: DateRange | undefined }
const EMPTY: Filters = { status: [], priority: [], branch: [], analyst: [], range: undefined }

function matches(f: Filters, row: ShareDemandRow): boolean {
  if (f.status.length && !f.status.includes(row.status)) return false
  if (f.priority.length && !f.priority.includes(row.priority)) return false
  if (f.branch.length && !f.branch.includes(row.branch)) return false
  if (f.analyst.length && !row.analysts.some((a) => f.analyst.includes(a.id))) return false
  if (f.range?.from) {
    const from = ymd(f.range.from)
    const to = f.range.to ? ymd(f.range.to) : from
    if (row.date < from || row.date > to) return false
  }
  return true
}

const columns: ColumnDef<ShareDemandRow>[] = [
  {
    accessorKey: "name",
    header: "Nome",
    meta: { flex: 2, minWidth: 320 },
    cell: ({ row }) => <TruncatedText text={row.original.name} />,
  },
  {
    accessorKey: "date",
    header: "Data",
    cell: ({ row }) => (
      <DateCell date={row.original.date} timeZone="UTC">
        {formatDateOnly(row.original.date)}
      </DateCell>
    ),
  },
  {
    accessorKey: "durationMinutes",
    header: "Duração (h)",
    cell: ({ row }) => `${hours(row.original.durationMinutes)}h`,
  },
  {
    id: "status",
    header: "Status",
    accessorFn: (row) => STATUS_LABELS[row.status] ?? row.status,
    cell: ({ row }) => <ColorBadge label={STATUS_LABELS[row.original.status] ?? row.original.status} color={STATUS_COLORS[row.original.status] ?? "#6b7280"} />,
  },
  {
    id: "priority",
    header: "Prioridade",
    accessorFn: (row) => PRIORITY_LABELS[row.priority] ?? row.priority,
    cell: ({ row }) => <ColorBadge label={PRIORITY_LABELS[row.original.priority] ?? row.original.priority} color={PRIORITY_COLORS[row.original.priority] ?? "#6b7280"} />,
  },
  {
    id: "analyst",
    header: "Analista",
    accessorFn: (row) => row.analysts.map((a) => a.name).join(", "),
    cell: ({ row }) => <BadgeList items={row.original.analysts} max={1} />,
  },
  {
    id: "requester",
    header: "Solicitante",
    accessorFn: (row) => row.requesters.map((a) => a.name).join(", "),
    cell: ({ row }) => <BadgeList items={row.original.requesters} max={1} />,
  },
  {
    id: "department",
    header: "Setor",
    accessorFn: (row) => row.departments.map((a) => a.name).join(", "),
    cell: ({ row }) => <BadgeList items={row.original.departments} max={1} />,
  },
  {
    id: "type",
    header: "Tipo",
    accessorFn: (row) => row.types.map((a) => a.name).join(", "),
    cell: ({ row }) => <BadgeList items={row.original.types} max={1} />,
  },
  {
    id: "projectName",
    header: "Projeto",
    meta: { flex: 2, minWidth: 280 },
    accessorFn: (row) => (row.project ? `${row.project.code} — ${row.project.name}` : ""),
    cell: ({ row }) =>
      row.original.project ? (
        <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: row.original.project.color }} />
          <span className="truncate">
            {row.original.project.code} — {row.original.project.name}
          </span>
        </span>
      ) : (
        "-"
      ),
  },
]

const branchColumn: ColumnDef<ShareDemandRow> = { accessorKey: "branch", header: "Filial", cell: ({ row }) => row.original.branch || "-" }

/** Read-only demands of a share link: filtered and sorted in the browser over the rows the server sent. */
export function ShareDemandsView({ rows, total }: { rows: ShareDemandRow[]; total: number }) {
  const [draft, setDraft] = useState<Filters>(EMPTY)
  const [applied, setApplied] = useState<Filters>(EMPTY)
  const visible = useMemo(() => rows.filter((row) => matches(applied, row)), [rows, applied])
  const totalHours = useMemo(() => visible.reduce((sum, row) => sum + row.durationMinutes, 0), [visible])

  const branchItems = useMemo(
    () => [...new Set(rows.map((r) => r.branch).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")).map((name) => ({ value: name, label: name })),
    [rows]
  )
  // The column and its filter only exist for clients whose demands have a filial.
  const shownColumns = useMemo(
    () => (branchItems.length ? [...columns.slice(0, 2), branchColumn, ...columns.slice(2)] : columns),
    [branchItems]
  )
  const analystItems = useMemo(() => {
    const byId = new Map<string, { value: string; label: string; color: string }>()
    for (const row of rows) for (const a of row.analysts) byId.set(a.id, { value: a.id, label: a.name, color: a.color })
    return [...byId.values()].sort((a, b) => a.label.localeCompare(b.label, "pt-BR"))
  }, [rows])
  const statusItems = useMemo(
    () => Object.keys(STATUS_LABELS).map((value) => ({ value, label: STATUS_LABELS[value], color: STATUS_COLORS[value] })),
    []
  )
  const priorityItems = useMemo(
    () => Object.keys(PRIORITY_LABELS).map((value) => ({ value, label: PRIORITY_LABELS[value], color: PRIORITY_COLORS[value] })),
    []
  )

  const filterPanel = (
    <DataTableFilterPanel
      onApply={() => setApplied(draft)}
      onClear={() => {
        setDraft(EMPTY)
        setApplied(EMPTY)
      }}
    >
      <div className="space-y-2">
        <Label>Status</Label>
        <MultiSelect items={statusItems} value={draft.status} onValueChange={(status) => setDraft((d) => ({ ...d, status }))} placeholder="Todos" searchPlaceholder="Buscar status..." />
      </div>
      <div className="space-y-2">
        <Label>Prioridade</Label>
        <MultiSelect items={priorityItems} value={draft.priority} onValueChange={(priority) => setDraft((d) => ({ ...d, priority }))} placeholder="Todas" searchPlaceholder="Buscar prioridade..." />
      </div>
      {branchItems.length > 0 && (
        <div className="space-y-2">
          <Label>Filial</Label>
          <MultiSelect items={branchItems} value={draft.branch} onValueChange={(branch) => setDraft((d) => ({ ...d, branch }))} placeholder="Todas" searchPlaceholder="Buscar filial..." />
        </div>
      )}
      <div className="space-y-2">
        <Label>Analista</Label>
        <MultiSelect items={analystItems} value={draft.analyst} onValueChange={(analyst) => setDraft((d) => ({ ...d, analyst }))} placeholder="Todos" searchPlaceholder="Buscar analista..." />
      </div>
      <div className="space-y-2">
        <Label>Data</Label>
        <DateRangePicker value={draft.range} onValueChange={(range) => setDraft((d) => ({ ...d, range }))} placeholder="Selecione uma data ou período" />
      </div>
    </DataTableFilterPanel>
  )

  return (
    <div className="space-y-3">
      {total > rows.length && (
        <p className="text-sm text-muted-foreground">
          Exibindo as {rows.length} demandas mais recentes de {total}.
        </p>
      )}
      <DataTable
        columns={shownColumns}
        data={visible}
        pageSize={25}
        searchPlaceholder="Buscar por qualquer informação..."
        filterPanel={filterPanel}
        emptyMessage="Nenhuma demanda para este cliente."
        footer={
          <p className="px-1 pt-2 text-sm text-muted-foreground">
            {visible.length} {visible.length === 1 ? "demanda" : "demandas"} · <span className="font-medium text-foreground">{hours(totalHours)}h</span> no total
          </p>
        }
      />
    </div>
  )
}
