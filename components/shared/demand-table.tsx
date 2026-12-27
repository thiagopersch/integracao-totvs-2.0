"use client"

import { useEffect, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { DataTable } from "@/components/shared/data-table"
import { DataTableFilterPanel } from "@/components/shared/data-table-filter-panel"
import { DateCell } from "@/components/shared/date-cell"
import { PageHeader } from "@/components/shared/page-header"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { DemandDeleteImpact } from "@/components/demands/demand-delete-impact"
import { EntityActionsCell } from "@/components/shared/entity-actions-cell"
import { createSelectColumn } from "@/components/shared/select-column"
import { ColorBadge } from "@/components/shared/color-badge"
import { BadgeList } from "@/components/shared/badge-list"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { MultiSelect, type MultiSelectItem } from "@/components/ui/multi-select"
import { Slider } from "@/components/ui/slider"
import { DateRangePicker } from "@/components/ui/date-range-picker"
import { format, parse } from "date-fns"
import type { DateRange } from "@/components/ui/date-range-picker"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { Plus, Copy, LayoutTemplate, MessageSquare, Pencil, FileDown, FileUp, Repeat } from "lucide-react"
import { SeriesScopeChoice } from "@/components/demands/demand-recurrence-fields"
import { WithTooltip } from "@/components/shared/with-tooltip"
import { describeRecurrence, toYmd, type RecurrenceFrequency } from "@/lib/demand-recurrence"
import type { SeriesScope } from "@/schemas/demand.schema"
import { deleteDemand, duplicateDemand, bulkDeleteDemands, setDemandStatus, type getDemandFilterOptions } from "@/actions/demands"
import { formatDateOnly } from "@/utils/format"
import { TruncatedText } from "@/components/shared/truncated-text"
import { toast } from "@/lib/toast"
import { useCrudTable } from "@/hooks/use-crud-table"
import { DemandBoard, DemandCalendar } from "@/components/demands/demand-views"
import { useHasPermission } from "@/hooks/use-permissions"
import { usePeriodFilter } from "@/hooks/use-period-filter"
import { PeriodSelect } from "@/components/shared/period-select"
import { TotalsByClientSummary } from "@/components/shared/totals-by-client-summary"
import { DemandExportDialog } from "@/components/shared/demand-export-dialog"
import { DemandImportDialog } from "@/components/shared/demand-import-dialog"
import type { Analyst, Client, DemandType, Tag } from "@/generated/prisma/client"
import { demandAnalysts, demandDepartments, demandRequesters, demandTypesOf } from "@/lib/demand-people"
import type { PaginationMeta } from "@/types/common"
import type { Period } from "@/lib/period"
import Link from "next/link"
import { branchItems, pruneBranchIds } from "@/lib/branches"
import { DemandFormDialog, type DemandFormCatalogs, type DemandFormContext, type DemandFormDefaults } from "@/components/demands/demand-form-dialog"
import { DemandThreadDialog } from "@/components/demands/demand-thread-dialog"
import { DemandLaunchTools } from "@/components/demands/demand-launch-tools"
import { takeDemandDraft } from "@/lib/demand-draft"
import type { DemandTemplate } from "@/lib/preferences"
import { usePreference } from "@/providers/preferences-provider"
import { RegistrySync } from "@/components/shared/registry-sync"
import { DemandBulkEditDialog } from "@/components/demands/demand-bulk-edit-dialog"
import { formatHours } from "@/lib/contract-usage"

type DemandRow = {
  id: string
  name: string
  description: string
  date: string | Date
  startTime: string | Date | null
  endTime: string | Date | null
  durationMinutes: number
  priority: string
  status: string
  notes: string | null
  demandAnalysts: { analyst: { id: string; name: string; color: string; userId?: string | null } }[]
  client: { id: string; name: string; color: string } | null
  branch: { id: string; name: string; color: string } | null
  demandRequesters: { requester: { id: string; name: string; color: string } }[]
  demandDepartments: { department: { id: string; name: string; color: string } }[]
  demandDemandTypes: { demandType: { id: string; name: string; color: string } }[]
  demandTags: { tag: Tag }[]
  project: { id: string; code: string; name: string; color: string } | null
  projectTask: { id: string; number: number; title: string } | null
  recurrence?: { id: string; frequency: string; weekdays: number[]; startDate: string | Date; endDate: string | Date } | null
}

function recurrenceLabel(r: NonNullable<DemandRow["recurrence"]>) {
  return describeRecurrence({
    frequency: r.frequency as RecurrenceFrequency,
    weekdays: r.weekdays,
    startDate: toYmd(new Date(r.startDate)),
    endDate: toYmd(new Date(r.endDate)),
  })
}

interface DemandTableProps {
  data: DemandRow[]
  meta: PaginationMeta
  analysts: Analyst[]
  clients: Client[]
  branches: DemandFormCatalogs["branches"]
  filterOptions: Awaited<ReturnType<typeof getDemandFilterOptions>>
  requesters: DemandFormCatalogs["requesters"]
  departments: DemandFormCatalogs["departments"]
  demandTypes: DemandType[]
  tags: Tag[]
  totalsByClient: { clientId: string; clientName: string; clientColor: string; hours: number }[]
  period: Period | null
  years: number[]
  monthsByYear: Record<number, number[]>
  /** Projects to link + the user's own analyst (default "Analista"). */
  formContext: DemandFormContext
  /** What the shared registry caches held when this page rendered (see components/demands/registry-sync.tsx). */
  registrySignature: Record<string, string>
}

const STATUS_LABELS: Record<string, string> = {
  PENDING: "Pendente",
  IN_PROGRESS: "Em Andamento",
  COMPLETED: "Concluída",
  CANCELLED: "Cancelada",
}

const VIEWS = [
  { value: "list", label: "Lista" },
  { value: "board", label: "Quadro" },
  { value: "calendar", label: "Calendário" },
] as const

const STATUS_COLORS: Record<string, string> = {
  PENDING: "#f97316",
  IN_PROGRESS: "#3b82f6",
  COMPLETED: "#22c55e",
  CANCELLED: "#ef4444",
}

const PRIORITY_LABELS: Record<string, string> = {
  LOW: "Baixa",
  MEDIUM: "Média",
  HIGH: "Alta",
  URGENT: "Urgente",
}

const PRIORITY_COLORS: Record<string, string> = {
  LOW: "#22c55e",
  MEDIUM: "#3b82f6",
  HIGH: "#f97316",
  URGENT: "#ef4444",
}

function formatDurationHours(minutes: number): string {
  return formatHours(minutes / 60)
}

const SORTABLE_COLUMNS = ["name", "branchName", "projectName", "date", "priority"]

/** Multi-select filters, keyed by their URL param (comma-separated ids/enum values). */
const MULTI_FILTER_KEYS = ["clientId", "branchId", "projectId", "analystId", "requesterId", "departmentId", "demandTypeId", "priority", "status", "tagId"] as const
type MultiFilterKey = (typeof MULTI_FILTER_KEYS)[number]

const MIN_DURATION_STEP = 15
const MIN_DURATION_FLOOR_MAX = 8 * 60

function parseDayParam(value: string | null): Date | undefined {
  return value ? parse(value, "yyyy-MM-dd", new Date()) : undefined
}

const joinNames = (items: { name: string }[]) => items.map((i) => i.name).join(", ")

export function DemandTable({
  data,
  meta,
  analysts,
  clients,
  branches,
  filterOptions,
  requesters,
  departments,
  demandTypes,
  tags,
  totalsByClient,
  period: initialPeriod,
  years,
  monthsByYear,
  formContext,
  registrySignature,
}: DemandTableProps) {
  const {
    searchParams,
    deleteDialog,
    setDeleteDialog,
    editDialog,
    setEditDialog,
    pushParams,
    handleDelete,
    sort,
    onSortChange,
    refresh,
    isPending,
    optimisticRows,
  } = useCrudTable<DemandRow>({
    // Demand of a series: the delete dialog asks whether the following ones go too.
    deleteAction: (id) => deleteDemand(id, deleteScope),
    deleteSuccessMessage: "Demanda excluída com sucesso",
    defaultSort: { field: "date", direction: "desc" },
  })
  const [deleteScope, setDeleteScope] = useState<SeriesScope>("this")
  const canCreate = useHasPermission("demands", "create")
  const canUpdate = useHasPermission("demands", "update")
  const [view = "list", setView] = usePreference<"list" | "board" | "calendar">("demands:view")

  function changeView(next: "list" | "board" | "calendar") {
    setView(next)
    // The board and the calendar show what the list loaded: load as much as the list allows.
    if (next !== "list" && meta.pageSize < 100) pushParams({ pageSize: 100, page: 1 })
  }

  async function moveDemand(row: DemandRow, status: string) {
    const result = await setDemandStatus(row.id, status)
    if (!result.success) return void toast.error(result.error ?? "Erro ao mover")
    toast.success("Situação atualizada")
    refresh()
  }
  const canDelete = useHasPermission("demands", "delete")
  const [exportOpen, setExportOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [bulkEdit, setBulkEdit] = useState<{ open: boolean; rows: DemandRow[]; clearSelection?: () => void }>({ open: false, rows: [] })
  const [multiFilters, setMultiFilters] = useState<Record<MultiFilterKey, string[]>>(
    () =>
      Object.fromEntries(
        MULTI_FILTER_KEYS.map((key) => [key, searchParams.get(key)?.split(",").filter(Boolean) ?? []])
      ) as Record<MultiFilterKey, string[]>
  )
  const [minDuration, setMinDuration] = useState(Number(searchParams.get("minDuration")) || 0)
  const [dateRange, setDateRange] = useState<DateRange | undefined>(() => {
    const from = parseDayParam(searchParams.get("dateFrom"))
    return from ? { from, to: parseDayParam(searchParams.get("dateTo")) } : undefined
  })
  const { period, setPeriod, isPending: isPeriodPending } = usePeriodFilter(initialPeriod)

  // What a new demand starts with (stopwatch, template or calendar event).
  const [newDefaults, setNewDefaults] = useState<DemandFormDefaults>()
  const [thread, setThread] = useState<{ id: string; name: string } | null>(null)
  const [templates, setTemplates] = usePreference<{ items: DemandTemplate[] }>("demandTemplates")

  const columns: ColumnDef<DemandRow>[] = useMemo(() => {
    function saveAsTemplate(row: DemandRow) {
      const name = row.name.slice(0, 60)
      const template: DemandTemplate = {
        name,
        values: {
          name: row.name,
          description: row.description.slice(0, 5000),
          clientId: row.client?.id,
          priority: row.priority,
          analystIds: row.demandAnalysts.map((a) => a.analyst.id),
          departmentIds: row.demandDepartments.map((d) => d.department.id),
          demandTypeIds: row.demandDemandTypes.map((t) => t.demandType.id),
          tagIds: row.demandTags.map((t) => t.tag.id),
        },
      }
      setTemplates({ items: [...(templates?.items ?? []).filter((t) => t.name !== name), template].slice(-20) })
      toast.success("Modelo salvo")
    }

    async function handleDuplicate(id: string) {
      const toastId = toast.loading("Duplicando demanda…")
      const result = await duplicateDemand(id).catch(() => ({ success: false as const, error: undefined, data: undefined }))
      if (!result.success || !result.data) {
        toast.error(result.error || "Erro ao duplicar", { id: toastId })
        return
      }
      toast.success("Demanda duplicada — ajuste a cópia", { id: toastId })
      refresh()
      if (canUpdate) {
        setEditDialog({ open: true, entity: result.data })
      }
    }

    const columns: ColumnDef<DemandRow>[] = [
    createSelectColumn<DemandRow>(),
    {
      accessorKey: "name",
      header: "Nome",
      // Wide name: the table scrolls horizontally rather than squeezing it.
      meta: { flex: 2, minWidth: 360 },
      cell: ({ row }) => (
        <span className="flex min-w-0 items-center gap-1.5">
          {row.original.recurrence && (
            <WithTooltip label={`Repetição: ${recurrenceLabel(row.original.recurrence)}`}>
              <Repeat className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Demanda recorrente" />
            </WithTooltip>
          )}
          <TruncatedText text={row.original.name} />
        </span>
      ),
    },
    {
      id: "client",
      header: "Cliente",
      meta: { exportValue: (row) => row.client?.name ?? "" },
      cell: ({ row }) =>
        row.original.client ? (
          <ColorBadge label={row.original.client.name} color={row.original.client.color} solid />
        ) : (
          "-"
        ),
    },
    ...(branches.length
      ? [
          {
            id: "branchName",
            header: "Filial",
            meta: { exportValue: (row: DemandRow) => row.branch?.name ?? "" },
            cell: ({ row }: { row: { original: DemandRow } }) =>
              row.original.branch ? <ColorBadge label={row.original.branch.name} color={row.original.branch.color} /> : "-",
          } satisfies ColumnDef<DemandRow>,
        ]
      : []),
    {
      accessorKey: "date",
      header: "Data",
      cell: ({ row }) => {
        const date = row.getValue("date") as string
        const { endTime } = row.original
        const end = endTime ? new Date(endTime).toISOString() : ""
        return (
          <span className="flex items-center gap-1">
            <DateCell date={date} timeZone="UTC">{formatDateOnly(date)}</DateCell>
            {end && end.slice(0, 10) > new Date(date).toISOString().slice(0, 10) && (
              <WithTooltip label={`Termina em ${formatDateOnly(end)} às ${end.slice(11, 16)}`}>
                <span className="text-xs text-muted-foreground" tabIndex={0}>+1</span>
              </WithTooltip>
            )}
          </span>
        )
      },
    },
    {
      accessorKey: "durationMinutes",
      header: "Duração (h)",
      cell: ({ row }) => `${formatDurationHours(row.getValue("durationMinutes") as number)}`,
    },
    {
      id: "analyst",
      header: "Analista",
      meta: { exportValue: (row) => joinNames(demandAnalysts(row)) },
      cell: ({ row }) => <BadgeList items={demandAnalysts(row.original)} max={1} />,
    },
    {
      id: "requester",
      header: "Solicitante",
      meta: { exportValue: (row) => joinNames(demandRequesters(row)) },
      cell: ({ row }) => <BadgeList items={demandRequesters(row.original)} max={1} />,
    },
    {
      id: "department",
      header: "Setor",
      meta: { exportValue: (row) => joinNames(demandDepartments(row)) },
      cell: ({ row }) => <BadgeList items={demandDepartments(row.original)} max={1} />,
    },
    {
      id: "demandType",
      header: "Tipo",
      meta: { exportValue: (row) => joinNames(demandTypesOf(row)) },
      cell: ({ row }) => <BadgeList items={demandTypesOf(row.original)} max={1} />,
    },
    {
      accessorKey: "priority",
      header: "Prioridade",
      cell: ({ row }) => {
        const priority = row.getValue("priority") as string
        return <ColorBadge label={PRIORITY_LABELS[priority]} color={PRIORITY_COLORS[priority]} />
      },
    },
    {
      id: "projectName",
      header: "Projeto",
      // Same width as "Nome".
      meta: { flex: 2, minWidth: 360, exportValue: (row) => (row.project ? `${row.project.code} — ${row.project.name}` : "") },
      cell: ({ row }) =>
        row.original.project ? (
          <Link
            href={`/operations/projects/${row.original.project.id}${row.original.projectTask ? `?task=${row.original.projectTask.id}` : ""}`}
            className="flex min-w-0 flex-col text-xs hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="flex items-center gap-1.5 font-medium">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: row.original.project.color }} />
              <span className="truncate">{row.original.project.code} — {row.original.project.name}</span>
            </span>
            {row.original.projectTask && <span className="truncate text-muted-foreground">#{row.original.projectTask.number} {row.original.projectTask.title}</span>}
          </Link>
        ) : (
          "-"
        ),
    },
  ]

  const actionsColumn: ColumnDef<DemandRow> = {
    id: "actions",
    cell: ({ row }) => (
      <EntityActionsCell
        onEdit={canUpdate ? () => setEditDialog({ open: true, entity: row.original }) : undefined}
        onDelete={
          canDelete
            ? () => {
                setDeleteScope("this")
                setDeleteDialog({ open: true, id: row.original.id })
              }
            : undefined
        }
        extraItems={
          <>
            <DropdownMenuItem onClick={() => setThread({ id: row.original.id, name: row.original.name })}>
              <MessageSquare className="h-4 w-4 mr-2" /> Comentários e anexos
            </DropdownMenuItem>
            {canCreate && (
              <>
                <DropdownMenuItem onClick={() => handleDuplicate(row.original.id)}>
                  <Copy className="h-4 w-4 mr-2" /> Duplicar
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => saveAsTemplate(row.original)}>
                  <LayoutTemplate className="h-4 w-4 mr-2" /> Salvar como modelo
                </DropdownMenuItem>
              </>
            )}
          </>
        }
      />
    ),
  }
    columns.push(actionsColumn)
    return columns
  }, [branches.length, canCreate, canUpdate, canDelete, refresh, setEditDialog, setDeleteDialog, setDeleteScope, templates, setTemplates])

  function startDemand(defaults?: DemandFormDefaults) {
    setNewDefaults(defaults)
    setEditDialog({ open: true })
  }

  useEffect(() => {
    if (!canCreate) return
    const timer = setTimeout(() => {
      const draft = takeDemandDraft()
      if (draft) startDemand(draft)
    }, 0)
    return () => clearTimeout(timer)
    // Only on arrival at the screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const newDialog = (
    <>
      <DemandLaunchTools onStart={startDemand} />
      <Button onClick={() => startDemand()}>
        <Plus className="h-4 w-4 mr-2" /> Nova Demanda
      </Button>
      <DemandFormDialog
        open={editDialog.open}
        onOpenChange={(open) => setEditDialog({ open, entity: open ? editDialog.entity : undefined })}
        catalogs={{ analysts, clients, branches, requesters, departments, demandTypes, tags }}
        context={formContext}
        demand={editDialog.entity}
        defaults={newDefaults}
        onSaved={refresh}
      />
    </>
  )

  /** Department filter options: all of them, or only those applying to one of the picked clients. */
  function departmentsForClientFilter(clientIds: string[]) {
    if (!clientIds.length) return filterOptions.departments
    const selected = new Set(clientIds)
    return filterOptions.departments.filter((d) => d.clientIds.some((id) => selected.has(id)))
  }

  function setMultiFilter(key: MultiFilterKey) {
    if (key === "clientId") {
      // Picking clients narrows the department filter: drop departments that apply to none of them.
      return (value: string[]) =>
        setMultiFilters((prev) => {
          const allowed = new Set(departmentsForClientFilter(value).map((d) => d.id))
          return {
            ...prev,
            clientId: value,
            branchId: pruneBranchIds(prev.branchId, filterOptions.branches, value),
            departmentId: prev.departmentId.filter((id) => allowed.has(id)),
          }
        })
    }
    return (value: string[]) => setMultiFilters((prev) => ({ ...prev, [key]: value }))
  }

  function applyFilters() {
    pushParams({
      ...Object.fromEntries(MULTI_FILTER_KEYS.map((key) => [key, multiFilters[key].join(",") || undefined])),
      dateFrom: dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : undefined,
      dateTo: dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : undefined,
      minDuration: minDuration || undefined,
      page: 1,
    })
  }

  function clearFilters() {
    setMultiFilters(Object.fromEntries(MULTI_FILTER_KEYS.map((key) => [key, []])) as unknown as Record<MultiFilterKey, string[]>)
    setDateRange(undefined)
    setMinDuration(0)
    pushParams({
      ...Object.fromEntries(MULTI_FILTER_KEYS.map((key) => [key, undefined])),
      dateFrom: undefined,
      dateTo: undefined,
      minDuration: undefined,
      page: 1,
    })
  }

  // Slider tops out at the longest demand in the period (whole hours), never below 8h.
  const maxDurationFilter = Math.max(MIN_DURATION_FLOOR_MAX, Math.ceil(filterOptions.maxDurationMinutes / 60) * 60)

  const multiFilterFields: { key: MultiFilterKey; label: string; items: MultiSelectItem[] }[] = [
    { key: "clientId", label: "Cliente", items: filterOptions.clients.map((c) => ({ value: c.id, label: c.name, color: c.color })) },
    { key: "branchId", label: "Filial", items: branchItems(filterOptions.branches, filterOptions.clients, multiFilters.clientId) },
    {
      key: "projectId",
      label: "Projeto",
      items: [
        { value: "none", label: "Sem projeto" },
        ...filterOptions.projects.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}`, color: p.color })),
      ],
    },
    { key: "analystId", label: "Analista", items: filterOptions.analysts.map((a) => ({ value: a.id, label: a.name, color: a.color })) },
    { key: "requesterId", label: "Solicitante", items: filterOptions.requesters.map((r) => ({ value: r.id, label: r.name, color: r.color })) },
    {
      key: "departmentId",
      label: "Setor",
      items: departmentsForClientFilter(multiFilters.clientId).map((d) => ({ value: d.id, label: d.name, color: d.color })),
    },
    { key: "demandTypeId", label: "Tipo", items: filterOptions.demandTypes.map((t) => ({ value: t.id, label: t.name, color: t.color })) },
    {
      key: "priority",
      label: "Prioridade",
      items: filterOptions.priorities.map((p) => ({ value: p, label: PRIORITY_LABELS[p], color: PRIORITY_COLORS[p] })),
    },
    {
      key: "status",
      label: "Status",
      items: filterOptions.statuses.map((st) => ({ value: st, label: STATUS_LABELS[st], color: STATUS_COLORS[st] })),
    },
    { key: "tagId", label: "Tags", items: filterOptions.tags.map((t) => ({ value: t.id, label: t.name, color: t.color })) },
  ]

  function renderMultiFilter(key: MultiFilterKey) {
    const field = multiFilterFields.find((f) => f.key === key)!
    return (
      <div key={key} className="space-y-2">
        <Label>{field.label}</Label>
        <MultiSelect
          items={field.items}
          value={multiFilters[key]}
          onValueChange={setMultiFilter(key)}
          placeholder={field.items.length ? "Todos" : "Nenhum no período"}
          searchPlaceholder={`Buscar ${field.label.toLowerCase()}...`}
          disabled={field.items.length === 0 && multiFilters[key].length === 0}
        />
      </div>
    )
  }

  const filterPanel = (
    <DataTableFilterPanel onApply={applyFilters} onClear={clearFilters}>
      {/* Filter box order: select fields first, then date range and slider. */}
      {renderMultiFilter("clientId")}
      {(filterOptions.branches.length > 0 || multiFilters.branchId.length > 0) && renderMultiFilter("branchId")}
      {renderMultiFilter("projectId")}
      {renderMultiFilter("analystId")}
      {renderMultiFilter("requesterId")}
      {renderMultiFilter("departmentId")}
      {renderMultiFilter("demandTypeId")}
      {renderMultiFilter("priority")}
      {renderMultiFilter("status")}
      {renderMultiFilter("tagId")}
      <div className="space-y-2">
        <Label>Data</Label>
        <DateRangePicker value={dateRange} onValueChange={setDateRange} placeholder="Selecione uma data ou período" />
      </div>
      <div className="space-y-2">
        <Label>Duração mínima: {formatDurationHours(Math.min(minDuration, maxDurationFilter))}</Label>
        <Slider
          min={0}
          max={maxDurationFilter}
          step={MIN_DURATION_STEP}
          value={Math.min(minDuration, maxDurationFilter)}
          onValueChange={setMinDuration}
          className="pt-2"
        />
      </div>
    </DataTableFilterPanel>
  )

  return (
    <>
      <RegistrySync signature={registrySignature} paused={editDialog.open || bulkEdit.open || importOpen || exportOpen} />
      <PageHeader title="Demandas" description="Gerenciar demandas">
        <PeriodSelect years={years} monthsByYear={monthsByYear} value={period} onChange={setPeriod} />
      </PageHeader>

      <DemandThreadDialog demand={thread} onClose={() => setThread(null)} />
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Visão das demandas">
        {VIEWS.map((item) => (
          <Button key={item.value} type="button" size="sm" variant={view === item.value ? "default" : "outline"} aria-pressed={view === item.value} onClick={() => changeView(item.value)}>
            {item.label}
          </Button>
        ))}
      </div>
      {view === "board" && (
        <DemandBoard
          rows={data}
          total={meta.total}
          statuses={STATUS_LABELS}
          colors={STATUS_COLORS}
          onOpen={canUpdate ? (row) => setEditDialog({ open: true, entity: row }) : undefined}
          onMove={canUpdate ? moveDemand : undefined}
        />
      )}
      {view === "calendar" && (
        <DemandCalendar
          rows={data}
          total={meta.total}
          statuses={STATUS_LABELS}
          colors={STATUS_COLORS}
          onOpen={canUpdate ? (row) => setEditDialog({ open: true, entity: row }) : undefined}
        />
      )}
      {view !== "list" && canCreate && <div className="mt-3">{newDialog}</div>}
      {view === "list" && (
      <DataTable
        refreshing={isPending || isPeriodPending}
        columns={columns}
        data={optimisticRows(data)}
        page={meta.page}
        pageSize={meta.pageSize}
        total={meta.total}
        pageCount={meta.totalPages}
        onPageChange={(p) => pushParams({ page: p })}
        onPageSizeChange={(ps) => pushParams({ pageSize: ps, page: 1 })}
        searchPlaceholder="Buscar por qualquer informação..."
        onSearch={(v) => pushParams({ search: v || undefined, page: 1 })}
        toolbarActions={canCreate ? newDialog : undefined}
        processExportActions={
          <DropdownMenuItem onClick={() => setExportOpen(true)}>
            <FileDown /> Exportar Demandas
          </DropdownMenuItem>
        }
        processActions={
          canCreate ? (
            <DropdownMenuItem onClick={() => setImportOpen(true)}>
              <FileUp /> Importar Demandas
            </DropdownMenuItem>
          ) : undefined
        }
        filterPanel={filterPanel}
        onRowClick={canUpdate ? (row) => setEditDialog({ open: true, entity: row }) : undefined}
        sort={sort}
        onSortChange={onSortChange}
        sortableColumns={SORTABLE_COLUMNS}
        footer={<TotalsByClientSummary totals={totalsByClient} />}
        bulkActions={!canUpdate ? undefined : (rows, clearSelection) => (
          <Button type="button" variant="outline" size="sm" onClick={() => setBulkEdit({ open: true, rows, clearSelection })}>
            <Pencil className="h-4 w-4 mr-2" /> Editar selecionados
          </Button>
        )}
        bulkDelete={!canDelete ? undefined : {
          getId: (row) => row.id,
          getRowLabel: (row) => row.name,
          action: bulkDeleteDemands,
          confirmTitle: "Excluir demandas selecionadas",
          confirmDescription: (count) =>
            `Tem certeza que deseja excluir ${count} demanda(s)? Elas deixarão de aparecer em todos os vínculos abaixo e podem ser restauradas depois.`,
          confirmContent: (rows) => <DemandDeleteImpact ids={rows.map((row) => row.id)} />,
          onSuccess: () => refresh(),
        }}
      />
      )}

      <DemandExportDialog
        clients={filterOptions.clients}
        branches={branches}
        years={years}
        monthsByYear={monthsByYear}
        open={exportOpen}
        onOpenChange={setExportOpen}
      />
      {canCreate && (
        <DemandImportDialog
          clients={clients}
          branches={branches}
          analysts={analysts}
          requesters={requesters}
          departments={departments}
          demandTypes={demandTypes}
          open={importOpen}
          onOpenChange={setImportOpen}
        />
      )}

      <DemandBulkEditDialog
        open={bulkEdit.open}
        onOpenChange={(open) => setBulkEdit((prev) => ({ ...prev, open }))}
        rows={bulkEdit.rows}
        catalogs={{ analysts, clients, branches, requesters, departments, demandTypes, tags }}
        context={formContext}
        onSaved={(allUpdated) => {
          if (allUpdated) bulkEdit.clearSelection?.()
          refresh()
        }}
      />

      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ open, id: deleteDialog.id })}
        title="Excluir Demanda"
        description="Tem certeza que deseja excluir esta demanda? Ela deixará de aparecer em todos os vínculos abaixo e pode ser restaurada depois."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => deleteDialog.id && handleDelete(deleteDialog.id)}
      >
        {deleteDialog.open && deleteDialog.id && <DemandDeleteImpact ids={[deleteDialog.id]} />}
        {deleteDialog.open && deleteDialog.id && data.find((r) => r.id === deleteDialog.id)?.recurrence && (
          <div className="space-y-1.5 rounded-lg border p-3">
            <p className="text-sm font-medium">Esta demanda faz parte de uma repetição</p>
            <SeriesScopeChoice action="excluir" value={deleteScope} onChange={setDeleteScope} />
          </div>
        )}
      </ConfirmDialog>
    </>
  )
}
