"use client"

import { useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { ExternalLink, Plus, RefreshCw } from "lucide-react"
import { ColorBadge } from "@/components/shared/color-badge"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { DataTable } from "@/components/shared/data-table"
import { DataTableFilterPanel } from "@/components/shared/data-table-filter-panel"
import { EntityActionsCell } from "@/components/shared/entity-actions-cell"
import { PageHeader } from "@/components/shared/page-header"
import { createSelectColumn } from "@/components/shared/select-column"
import { RecordUsersCell } from "@/components/shared/record-users-cell"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { Field, FieldLabel } from "@/components/ui/field"
import { ClientSelect } from "@/components/shared/client-select"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { bulkDeleteSheetSyncs, deleteSheetSync, setSheetSyncActive } from "@/actions/demand-sheet-syncs"
import { useCrudTable } from "@/hooks/use-crud-table"
import { useHasPermission } from "@/hooks/use-permissions"
import { REPORT_PERIOD_LABELS, isReportPeriodKind } from "@/lib/report-period"
import { REPORT_SCHEDULES } from "@/lib/report-schedule"
import type { PaginationMeta } from "@/types/common"
import { GoogleSettingsCard } from "./google-settings-card"
import { SheetSyncFormDialog } from "./sheet-sync-form-dialog"
import type { BranchOption } from "@/lib/branches"
import { SheetSyncRunDialog } from "./sheet-sync-run-dialog"
import {
  SCHEDULE_LABELS,
  STATUS_BADGE,
  describeSchedule,
  formatDateTime,
  isOverdue,
  type GoogleAccount,
  type ClientOption,
  type SelectItemOption,
  type SheetSyncRow,
} from "./shared"

const SORTABLE_COLUMNS = ["name", "isActive", "schedule", "lastRunAt"]
const FILTER_KEYS = ["clientId", "schedule", "status", "lastRunStatus"] as const
const ALL = "all"

type Filters = Record<(typeof FILTER_KEYS)[number], string>

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
}) {
  const items = [{ value: ALL, label: "Todos" }, ...options]
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Select items={items} value={value || ALL} onValueChange={(v) => onChange(!v || v === ALL ? "" : v)}>
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

interface Props {
  data: SheetSyncRow[]
  meta: PaginationMeta
  clients: ClientOption[]
  branches: BranchOption[]
  analysts: SelectItemOption[]
  google: GoogleAccount | null
  canManageGoogle: boolean
  /** Years offered by "Atualizar agora". */
  years: number[]
  /** Admin: show who each sync belongs to. */
  showUsers?: boolean
  /** Clients of other users' syncs that are not released to the viewer (names only, never form options). */
  extraClients?: { id: string; name: string }[]
}

export function SheetSyncTable({
  data,
  meta,
  clients,
  branches,
  analysts,
  google,
  canManageGoogle,
  years,
  showUsers = false,
  extraClients = [],
}: Props) {
  const {
    searchParams,
    deleteDialog,
    setDeleteDialog,
    editDialog,
    setEditDialog,
    pushParams,
    handleDelete,
    handleToggleStatus,
    optimisticRows,
    sort,
    onSortChange,
    refresh,
    isPending,
  } = useCrudTable<SheetSyncRow>({
    statusKey: "isActive",
    deleteAction: deleteSheetSync,
    setStatusAction: setSheetSyncActive,
    deleteSuccessMessage: "Planilha removida",
    defaultSort: { field: "name", direction: "asc" },
  })
  const canCreate = useHasPermission("sheet_syncs", "create")
  const canUpdate = useHasPermission("sheet_syncs", "update")
  const canDelete = useHasPermission("sheet_syncs", "delete")
  const canExecute = useHasPermission("sheet_syncs", "execute")
  // Bumped on every opening so the dialogs start from a fresh state.
  const [dialogKey, setDialogKey] = useState(0)
  const [runDialog, setRunDialog] = useState<{ open: boolean; sync?: SheetSyncRow }>({ open: false })
  const [filters, setFilters] = useState<Filters>(
    () => Object.fromEntries(FILTER_KEYS.map((key) => [key, searchParams.get(key) ?? ""])) as Filters
  )
  const setFilter = (key: keyof Filters) => (value: string) => setFilters((f) => ({ ...f, [key]: value }))

  const columns = useMemo<ColumnDef<SheetSyncRow>[]>(() => {
    const clientName = new Map([...extraClients, ...clients].map((c) => [c.id, c.name]))
    const analystName = new Map(analysts.map((a) => [a.id, a.name]))
    const clientNames = (ids: string[]) => ids.map((id) => clientName.get(id) ?? id).join(", ")
    const describeClients = (ids: string[]) =>
      ids.length === 0
        ? "Todos os clientes com demandas"
        : ids.length === 1
          ? (clientName.get(ids[0]) ?? "1 cliente")
          : `${ids.length} clientes`

    function openForm(sync?: SheetSyncRow) {
      setDialogKey((k) => k + 1)
      setEditDialog({ open: true, entity: sync })
    }
    function openRun(sync: SheetSyncRow) {
      setDialogKey((k) => k + 1)
      setRunDialog({ open: true, sync })
    }

    const cols: ColumnDef<SheetSyncRow>[] = [
      createSelectColumn<SheetSyncRow>(),
      {
        accessorKey: "isActive",
        header: "Status",
        meta: { width: 100, minWidth: 100, flex: 0, exportValue: (row) => (row.isActive ? "Ativo" : "Inativo") },
        cell: ({ row }) =>
          row.original.isActive ? (
            <ColorBadge label="Ativo" color="#22c55e" />
          ) : (
            <ColorBadge label="Inativo" color="#6b7280" />
          ),
      },
      {
        accessorKey: "name",
        header: "Nome / planilha",
        meta: { flex: 2, minWidth: 220 },
        cell: ({ row }) => (
          <div className="min-w-0 py-1">
            <div className="truncate font-medium" title={row.original.name}>
              {row.original.name}
            </div>
            <a
              href={row.original.spreadsheetUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-primary underline"
            >
              Abrir planilha <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        ),
      },
      {
        id: "clients",
        header: "Clientes",
        meta: { minWidth: 160, exportValue: (row) => (row.clientIds.length ? clientNames(row.clientIds) : "Todos") },
        cell: ({ row }) => (
          <div className="min-w-0 py-1 text-xs">
            <div className="max-w-[480px] truncate" title={clientNames(row.original.clientIds)}>
              {describeClients(row.original.clientIds)}
              {row.original.branchIds.length > 0 && ` · ${row.original.branchIds.length} filial(is)`}
            </div>
            <div className="truncate text-muted-foreground">
              Período:{" "}
              {isReportPeriodKind(row.original.period)
                ? REPORT_PERIOD_LABELS[row.original.period]
                : row.original.period}
            </div>
            {row.original.analystIds.length > 0 && (
              <div className="max-w-[480px] truncate text-muted-foreground">
                Analistas: {row.original.analystIds.map((id) => analystName.get(id) ?? id).join(", ")}
              </div>
            )}
          </div>
        ),
      },
      ...(showUsers
        ? [
            {
              id: "users",
              header: "Usuários",
              enableSorting: false,
              meta: {
                minWidth: 160,
                exportValue: (row: SheetSyncRow) => (row.users ?? []).map((u) => u.name).join(", "),
              },
              cell: ({ row }: { row: { original: SheetSyncRow } }) => (
                <RecordUsersCell users={row.original.users ?? []} />
              ),
            } satisfies ColumnDef<SheetSyncRow>,
          ]
        : []),
      {
        accessorKey: "schedule",
        header: "Atualização",
        meta: { minWidth: 200, exportValue: (row) => describeSchedule(row) },
        cell: ({ row }) => (
          <div className="py-1 text-xs">
            <div>{describeSchedule(row.original)}</div>
            {row.original.isActive && row.original.schedule !== "NONE" && (
              <div className={isOverdue(row.original) ? "text-destructive" : "text-muted-foreground"}>
                Próxima: {formatDateTime(row.original.nextRunAt)}
                {isOverdue(row.original) && " (atrasada)"}
              </div>
            )}
            {row.original.syncOnDemandChange && (
              <div className="text-muted-foreground">+ ao lançar/alterar demanda</div>
            )}
            {row.original.isActive && row.original.pendingSyncAt && (
              <Badge variant="secondary" className="mt-1">
                atualização pendente
              </Badge>
            )}
          </div>
        ),
      },
      {
        accessorKey: "lastRunAt",
        header: "Última atualização",
        meta: {
          minWidth: 160,
          exportValue: (row) =>
            [
              formatDateTime(row.lastRunAt),
              row.lastRunStatus ? STATUS_BADGE[row.lastRunStatus]?.label : null,
              row.lastRunMessage,
            ]
              .filter(Boolean)
              .join(" — "),
        },
        cell: ({ row }) => {
          const status = row.original.lastRunStatus ? STATUS_BADGE[row.original.lastRunStatus] : null
          return (
            <div className="min-w-0 py-1 text-xs" title={row.original.lastRunMessage ?? undefined}>
              <div>{formatDateTime(row.original.lastRunAt)}</div>
              {status && <Badge variant={status.variant}>{status.label}</Badge>}
              {row.original.lastRunStatus === "FAILED" && row.original.lastRunMessage && (
                <div className="mt-1 max-w-[480px] truncate text-destructive">{row.original.lastRunMessage}</div>
              )}
            </div>
          )
        },
      },
    ]
    if (canUpdate || canDelete || canExecute) {
      cols.push({
        id: "actions",
        cell: ({ row }) => (
          <EntityActionsCell
            onToggleStatus={canUpdate ? () => handleToggleStatus(row.original.id, row.original.isActive) : undefined}
            isActive={row.original.isActive}
            beforeEdit={
              canExecute ? (
                <DropdownMenuItem disabled={!google} onClick={() => openRun(row.original)}>
                  <RefreshCw className="mr-2 h-4 w-4" /> Atualizar agora
                </DropdownMenuItem>
              ) : undefined
            }
            onEdit={canUpdate ? () => openForm(row.original) : undefined}
            onDelete={canDelete ? () => setDeleteDialog({ open: true, id: row.original.id }) : undefined}
          />
        ),
      })
    }
    return cols
  }, [
    clients,
    extraClients,
    showUsers,
    analysts,
    google,
    canUpdate,
    canDelete,
    canExecute,
    handleToggleStatus,
    setDeleteDialog,
    setEditDialog,
  ])

  const filterPanel = (
    <DataTableFilterPanel
      onApply={() => pushParams({ ...filters, page: 1 })}
      onClear={() => {
        setFilters(Object.fromEntries(FILTER_KEYS.map((key) => [key, ""])) as Filters)
        pushParams({ ...Object.fromEntries(FILTER_KEYS.map((key) => [key, undefined])), page: 1 })
      }}
    >
      <Field>
        <FieldLabel>Cliente</FieldLabel>
        <ClientSelect
          clients={clients}
          value={filters.clientId}
          onValueChange={setFilter("clientId")}
          emptyLabel="Todos"
        />
      </Field>
      <FilterSelect
        label="Frequência"
        value={filters.schedule}
        onChange={setFilter("schedule")}
        options={REPORT_SCHEDULES.map((s) => ({ value: s, label: SCHEDULE_LABELS[s] }))}
      />
      <FilterSelect
        label="Status"
        value={filters.status}
        onChange={setFilter("status")}
        options={[
          { value: "active", label: "Ativo" },
          { value: "inactive", label: "Inativo" },
        ]}
      />
      <FilterSelect
        label="Última atualização"
        value={filters.lastRunStatus}
        onChange={setFilter("lastRunStatus")}
        options={Object.entries(STATUS_BADGE).map(([value, { label }]) => ({ value, label }))}
      />
    </DataTableFilterPanel>
  )

  return (
    <>
      <PageHeader
        title="Planilhas Google"
        description="Mantém o apontamento de horas no Google Sheets atualizado com as demandas do mês na aba do período (ex.: Outubro26), na frequência definida e logo após cada demanda lançada ou alterada. Em Atualizar agora você escolhe o mês de referência."
      />
      <div className="mb-4">
        <GoogleSettingsCard google={google} canManage={canManageGoogle} />
      </div>
      <DataTable
        refreshing={isPending}
        columns={columns}
        data={optimisticRows(data)}
        page={meta.page}
        pageSize={meta.pageSize}
        total={meta.total}
        pageCount={meta.totalPages}
        onPageChange={(p) => pushParams({ page: p })}
        onPageSizeChange={(ps) => pushParams({ pageSize: ps, page: 1 })}
        searchPlaceholder="Buscar por nome..."
        searchDefaultValue={searchParams.get("search") ?? ""}
        onSearch={(v) => pushParams({ search: v || undefined, page: 1 })}
        emptyMessage="Nenhuma planilha cadastrada."
        toolbarActions={
          canCreate ? (
            <Button
              onClick={() => {
                setDialogKey((k) => k + 1)
                setEditDialog({ open: true })
              }}
            >
              <Plus className="mr-2 h-4 w-4" /> Nova planilha
            </Button>
          ) : undefined
        }
        filterPanel={filterPanel}
        sort={sort}
        onSortChange={onSortChange}
        sortableColumns={SORTABLE_COLUMNS}
        bulkDelete={
          canDelete
            ? {
                getId: (row) => row.id,
                getRowLabel: (row) => row.name,
                action: bulkDeleteSheetSyncs,
                confirmDescription: (count) =>
                  `Excluir ${count} planilha(s) selecionada(s)? Elas deixam de ser atualizadas; os arquivos no Google Drive não são alterados.`,
                onSuccess: () => refresh(),
              }
            : undefined
        }
      />

      <SheetSyncFormDialog
        key={`form-${dialogKey}`}
        open={editDialog.open}
        onOpenChange={(open) => setEditDialog((d) => ({ ...d, open }))}
        sync={editDialog.entity}
        clients={clients}
        branches={branches}
        analysts={analysts}
        google={google}
        onSaved={refresh}
      />
      {runDialog.sync && (
        <SheetSyncRunDialog
          key={`run-${dialogKey}`}
          sync={runDialog.sync}
          years={years}
          open={runDialog.open}
          onOpenChange={(open) => setRunDialog((d) => ({ ...d, open }))}
          onFinished={refresh}
        />
      )}
      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ open, id: deleteDialog.id })}
        title="Excluir planilha?"
        description="A planilha deixa de ser atualizada. O arquivo no Google Drive não é alterado nem excluído."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => deleteDialog.id && handleDelete(deleteDialog.id)}
      />
    </>
  )
}
