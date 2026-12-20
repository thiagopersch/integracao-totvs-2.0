"use client"

import { useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { ArrowDown, ArrowUp, CheckCircle2, Loader2, Plus, PlugZap, XCircle } from "lucide-react"
import { deleteAiAssistant, moveAiAssistant, setAiAssistantActive, testAiAssistant } from "@/actions/integrations/ai-assistants"
import { ColorBadge } from "@/components/shared/color-badge"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { DataTable } from "@/components/shared/data-table"
import { DataTableFilterPanel } from "@/components/shared/data-table-filter-panel"
import { EntityActionsCell } from "@/components/shared/entity-actions-cell"
import { PageHeader } from "@/components/shared/page-header"
import { WarningBadge } from "@/components/shared/warning-badge"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { Field, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useCrudTable } from "@/hooks/use-crud-table"
import { useHasPermission } from "@/hooks/use-permissions"
import { AI_PROVIDER_LABELS, type AiProviderId } from "@/lib/ai/types"
import { toast } from "@/lib/toast"
import { formatDate } from "@/utils/format"
import type { PaginationMeta } from "@/types/common"
import { AiAssistantFormDialog } from "./ai-assistant-form-dialog"
import type { AiAssistantRow } from "./shared"

const SORTABLE_COLUMNS = ["priority", "provider", "model", "timeoutSeconds", "retryAttempts", "isActive", "lastCheckedAt"]
const ALL = "all"
const PROVIDER_FILTER_ITEMS = [
  { value: ALL, label: "Todos" },
  ...(Object.keys(AI_PROVIDER_LABELS) as AiProviderId[]).map((p) => ({ value: p, label: AI_PROVIDER_LABELS[p] })),
]
const STATUS_FILTER_ITEMS = [
  { value: ALL, label: "Todos" },
  { value: "active", label: "Ativos" },
  { value: "inactive", label: "Inativos" },
]

interface Props {
  data: AiAssistantRow[]
  meta: PaginationMeta
  /** Active assistants of the whole organization (not only this page). */
  activeCount: number
  providersWithKey: AiProviderId[]
}

export function AiAssistantTable({ data, meta, activeCount, providersWithKey }: Props) {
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
  } = useCrudTable<AiAssistantRow>({
    statusKey: "isActive",
    deleteAction: deleteAiAssistant,
    setStatusAction: setAiAssistantActive,
    deleteSuccessMessage: "Assistente excluído",
    defaultSort: { field: "priority", direction: "asc" },
  })
  const canCreate = useHasPermission("ai_assistants", "create")
  const canUpdate = useHasPermission("ai_assistants", "update")
  const canDelete = useHasPermission("ai_assistants", "delete")

  const [dialogKey, setDialogKey] = useState(0)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [status, setStatus] = useState(searchParams.get("status") ?? "")
  const [provider, setProvider] = useState(searchParams.get("provider") ?? "")

  async function handleTest(assistant: AiAssistantRow) {
    setBusyId(assistant.id)
    const result = await testAiAssistant(assistant.id)
    setBusyId(null)
    if (result.success) toast.success(`${assistant.model}: conexão funcionando`)
    else toast.error(result.error)
    refresh()
  }

  async function handleMove(assistant: AiAssistantRow, direction: "up" | "down") {
    setBusyId(assistant.id)
    const result = await moveAiAssistant(assistant.id, direction)
    setBusyId(null)
    if (!result.success) toast.error(result.error)
    refresh()
  }

  const columns = useMemo<ColumnDef<AiAssistantRow>[]>(() => {
    function openForm(assistant?: AiAssistantRow) {
      setDialogKey((k) => k + 1)
      setEditDialog({ open: true, entity: assistant })
    }
    const positionLabel = (row: AiAssistantRow) =>
      row.position === null ? "Inativo" : row.position === 1 ? "Principal" : `Reserva ${row.position - 1}`

    return [
      {
        accessorKey: "priority",
        header: "Ordem",
        meta: { width: 130, minWidth: 130, flex: 0, exportValue: (row) => positionLabel(row) },
        cell: ({ row }) => {
          const position = row.original.position
          if (position === null) return <span className="text-xs text-muted-foreground">—</span>
          return <ColorBadge label={positionLabel(row.original)} color={position === 1 ? "#22c55e" : "#3b82f6"} />
        },
      },
      {
        accessorKey: "provider",
        header: "Provedor",
        meta: { flex: 1, minWidth: 150, exportValue: (row) => AI_PROVIDER_LABELS[row.provider] },
        cell: ({ row }) => <span className="block truncate text-sm">{AI_PROVIDER_LABELS[row.original.provider]}</span>,
      },
      {
        accessorKey: "model",
        header: "Modelo",
        meta: { flex: 2, minWidth: 200, exportValue: (row) => row.model },
        cell: ({ row }) => (
          <div className="min-w-0 py-1 font-medium" title={row.original.model}>
            <span className="block truncate">{row.original.model}</span>
          </div>
        ),
      },
      {
        accessorKey: "timeoutSeconds",
        header: "Tempo limite",
        meta: { width: 120, minWidth: 120, flex: 0, exportValue: (row) => `${row.timeoutSeconds} s` },
        cell: ({ row }) => <span className="text-sm">{row.original.timeoutSeconds} s</span>,
      },
      {
        accessorKey: "retryAttempts",
        header: "Tentativas",
        meta: { width: 110, minWidth: 110, flex: 0, exportValue: (row) => String(row.retryAttempts) },
        cell: ({ row }) => <span className="text-sm">{row.original.retryAttempts}</span>,
      },
      {
        accessorKey: "isActive",
        header: "Status",
        meta: { width: 100, minWidth: 100, flex: 0, exportValue: (row) => (row.isActive ? "Ativo" : "Inativo") },
        cell: ({ row }) => (
          <ColorBadge label={row.original.isActive ? "Ativo" : "Inativo"} color={row.original.isActive ? "#22c55e" : "#6b7280"} />
        ),
      },
      {
        accessorKey: "lastCheckedAt",
        header: "Último teste",
        meta: {
          minWidth: 280,
          exportValue: (row) => (row.lastCheckedAt ? formatDate(row.lastCheckedAt) : "Nunca testado"),
        },
        cell: ({ row }) => {
          const assistant = row.original
          if (!assistant.lastCheckedAt) {
            if (!canUpdate) return <span className="text-xs text-muted-foreground">Nunca testado</span>
            return (
              <div className="flex flex-wrap items-center gap-2 py-1">
                <WarningBadge label="Nunca testado" hint="Teste a conexão para confirmar que a chave e o modelo funcionam." />
                <Button variant="outline" size="xs" disabled={busyId === assistant.id} onClick={() => void handleTest(assistant)}>
                  {busyId === assistant.id ? <Loader2 className="mr-1 size-3 animate-spin" /> : <PlugZap className="mr-1 size-3" />}
                  Testar agora
                </Button>
              </div>
            )
          }
          return (
            <div className="flex min-w-0 items-start gap-1.5 py-1 text-xs">
              {assistant.lastError ? (
                <XCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" />
              ) : (
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-green-600 dark:text-green-500" />
              )}
              <div className="min-w-0">
                <div>{formatDate(assistant.lastCheckedAt)}</div>
                {assistant.lastError && <div className="text-destructive">{assistant.lastError}</div>}
              </div>
            </div>
          )
        },
      },
      {
        id: "actions",
        cell: ({ row }) => {
          const assistant = row.original
          const busy = busyId === assistant.id
          return (
            <EntityActionsCell
              onToggleStatus={canUpdate ? () => handleToggleStatus(assistant.id, assistant.isActive) : undefined}
              isActive={assistant.isActive}
              onEdit={canUpdate ? () => openForm(assistant) : undefined}
              extraItems={
                canUpdate ? (
                  <>
                    <DropdownMenuItem disabled={busy} onClick={() => void handleTest(assistant)}>
                      {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PlugZap className="mr-2 h-4 w-4" />}
                      Testar conexão
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={busy} onClick={() => void handleMove(assistant, "up")}>
                      <ArrowUp className="mr-2 h-4 w-4" /> Subir na ordem
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={busy} onClick={() => void handleMove(assistant, "down")}>
                      <ArrowDown className="mr-2 h-4 w-4" /> Descer na ordem
                    </DropdownMenuItem>
                  </>
                ) : undefined
              }
              onDelete={canDelete ? () => setDeleteDialog({ open: true, id: assistant.id }) : undefined}
            />
          )
        },
      },
    ]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canUpdate, canDelete, busyId, handleToggleStatus, setDeleteDialog, setEditDialog])

  const filterPanel = (
    <DataTableFilterPanel
      onApply={() => pushParams({ status: status || undefined, provider: provider || undefined, page: 1 })}
      onClear={() => {
        setStatus("")
        setProvider("")
        pushParams({ status: undefined, provider: undefined, page: 1 })
      }}
    >
      <Field>
        <FieldLabel>Provedor</FieldLabel>
        <Select items={PROVIDER_FILTER_ITEMS} value={provider || ALL} onValueChange={(v) => setProvider(!v || v === ALL ? "" : v)}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PROVIDER_FILTER_ITEMS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field>
        <FieldLabel>Status</FieldLabel>
        <Select items={STATUS_FILTER_ITEMS} value={status || ALL} onValueChange={(v) => setStatus(!v || v === ALL ? "" : v)}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUS_FILTER_ITEMS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    </DataTableFilterPanel>
  )

  return (
    <>
      <PageHeader
        title="Assistentes IA"
        description="O primeiro assistente ativo atende. Se ele falhar (sobrecarga, limite de uso, fora do ar ou tempo esgotado), o próximo da ordem assume, e assim por diante."
      />
      {activeCount === 0 && (
        <p className="mb-3 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
          Nenhum assistente ativo: o Assistente IA está desligado. Cadastre ou ative um para usá-lo.
        </p>
      )}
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
        searchPlaceholder="Buscar por modelo..."
        searchDefaultValue={searchParams.get("search") ?? ""}
        onSearch={(v) => pushParams({ search: v || undefined, page: 1 })}
        emptyMessage="Nenhum assistente cadastrado."
        toolbarActions={
          canCreate ? (
            <Button
              onClick={() => {
                setDialogKey((k) => k + 1)
                setEditDialog({ open: true })
              }}
            >
              <Plus className="mr-2 h-4 w-4" /> Novo assistente
            </Button>
          ) : undefined
        }
        filterPanel={filterPanel}
        sort={sort}
        onSortChange={onSortChange}
        sortableColumns={SORTABLE_COLUMNS}
      />

      <AiAssistantFormDialog
        key={`form-${dialogKey}`}
        open={editDialog.open}
        onOpenChange={(open) => setEditDialog((d) => ({ ...d, open }))}
        assistant={editDialog.entity}
        providersWithKey={providersWithKey}
        onSaved={refresh}
      />
      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ open, id: deleteDialog.id })}
        title="Excluir assistente?"
        description="O assistente e a chave salva são removidos. Sem nenhum assistente ativo, o Assistente IA fica desligado."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => deleteDialog.id && handleDelete(deleteDialog.id)}
      />
    </>
  )
}
