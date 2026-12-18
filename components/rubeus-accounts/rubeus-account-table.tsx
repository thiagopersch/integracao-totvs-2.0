"use client"

import { WarningBadge } from "@/components/shared/warning-badge"
import { useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { CheckCircle2, Loader2, Plus, PlugZap, XCircle } from "lucide-react"
import {
  deleteRubeusCredential,
  setRubeusCredentialActive,
  testRubeusCredential,
} from "@/actions/admin/rubeus-credentials"
import { ColorBadge } from "@/components/shared/color-badge"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { DataTable } from "@/components/shared/data-table"
import { DataTableFilterPanel } from "@/components/shared/data-table-filter-panel"
import { EntityActionsCell } from "@/components/shared/entity-actions-cell"
import { PageHeader } from "@/components/shared/page-header"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { Field, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useCrudTable } from "@/hooks/use-crud-table"
import { useHasPermission } from "@/hooks/use-permissions"
import { toast } from "@/lib/toast"
import { formatDate } from "@/utils/format"
import { RecordUsersCell } from "@/components/shared/record-users-cell"
import type { PaginationMeta } from "@/types/common"
import { RubeusAccountFormDialog } from "./rubeus-account-form-dialog"
import type { RubeusAccountRow } from "./shared"

const SORTABLE_COLUMNS = ["name", "email", "isActive", "lastCheckedAt"]
const ALL = "all"

interface Props {
  data: RubeusAccountRow[]
  meta: PaginationMeta
  /** Admin: show who each account belongs to. */
  showUsers?: boolean
}

export function RubeusAccountTable({ data, meta, showUsers = false }: Props) {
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
  } = useCrudTable<RubeusAccountRow>({
    statusKey: "isActive",
    deleteAction: deleteRubeusCredential,
    setStatusAction: setRubeusCredentialActive,
    deleteSuccessMessage: "Conta Rubeus excluída",
    defaultSort: { field: "name", direction: "asc" },
  })
  const canCreate = useHasPermission("rubeus_credentials", "create")
  const canUpdate = useHasPermission("rubeus_credentials", "update")
  const canDelete = useHasPermission("rubeus_credentials", "delete")

  const [dialogKey, setDialogKey] = useState(0)
  const [testingId, setTestingId] = useState<string | null>(null)
  const [status, setStatus] = useState(searchParams.get("status") ?? "")

  async function handleTest(account: RubeusAccountRow) {
    setTestingId(account.id)
    const result = await testRubeusCredential(account.id)
    setTestingId(null)
    if (result.success) toast.success("Login na Rubeus realizado com sucesso")
    else toast.error(result.error)
    refresh()
  }

  const columns = useMemo<ColumnDef<RubeusAccountRow>[]>(() => {
    function openForm(account?: RubeusAccountRow) {
      setDialogKey((k) => k + 1)
      setEditDialog({ open: true, entity: account })
    }

    return [
      {
        accessorKey: "name",
        header: "Nome",
        meta: { flex: 2, minWidth: 200, exportValue: (row) => row.name },
        cell: ({ row }) => (
          <div className="min-w-0 py-1 font-medium" title={row.original.name}>
            <span className="block truncate">{row.original.name}</span>
          </div>
        ),
      },
      {
        accessorKey: "email",
        header: "E-mail",
        meta: { flex: 2, minWidth: 220, exportValue: (row) => row.email },
        cell: ({ row }) => <span className="block truncate text-sm">{row.original.email}</span>,
      },
      ...(showUsers
        ? [
            {
              id: "users",
              header: "Usuários",
              enableSorting: false,
              meta: { minWidth: 180, exportValue: (row: RubeusAccountRow) => (row.users ?? []).map((u) => u.name).join(", ") },
              cell: ({ row }: { row: { original: RubeusAccountRow } }) => <RecordUsersCell users={row.original.users ?? []} />,
            } satisfies ColumnDef<RubeusAccountRow>,
          ]
        : []),
      {
        accessorKey: "isActive",
        header: "Status",
        meta: { width: 100, minWidth: 100, flex: 0, exportValue: (row) => (row.isActive ? "Ativa" : "Inativa") },
        cell: ({ row }) => (
          <ColorBadge
            label={row.original.isActive ? "Ativa" : "Inativa"}
            color={row.original.isActive ? "#22c55e" : "#6b7280"}
          />
        ),
      },
      {
        accessorKey: "lastCheckedAt",
        header: "Último teste",
        meta: {
          minWidth: 290,
          exportValue: (row) => (row.lastCheckedAt ? formatDate(row.lastCheckedAt) : "Nunca testada"),
        },
        cell: ({ row }) => {
          const account = row.original
          if (!account.lastCheckedAt) {
            if (!canUpdate || !account.isActive)
              return <span className="text-xs text-muted-foreground">Nunca testada</span>
            return (
              <div className="flex flex-wrap items-center gap-2 py-1">
                <WarningBadge
                  label="Nunca testada"
                  hint="Teste o login para confirmar que a senha salva ainda funciona."
                />
                <Button
                  variant="outline"
                  size="xs"
                  disabled={testingId === account.id}
                  onClick={() => void handleTest(account)}
                >
                  {testingId === account.id ? (
                    <Loader2 className="mr-1 size-3 animate-spin" />
                  ) : (
                    <PlugZap className="mr-1 size-3" />
                  )}
                  Testar agora
                </Button>
              </div>
            )
          }
          return (
            <div className="flex min-w-0 items-start gap-1.5 py-1 text-xs">
              {account.lastError ? (
                <XCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" />
              ) : (
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-green-600 dark:text-green-500" />
              )}
              <div className="min-w-0">
                <div>{formatDate(account.lastCheckedAt)}</div>
                {account.lastError && <div className="text-destructive">{account.lastError}</div>}
              </div>
            </div>
          )
        },
      },
      {
        id: "actions",
        cell: ({ row }) => {
          const account = row.original
          return (
            <EntityActionsCell
              onToggleStatus={canUpdate ? () => handleToggleStatus(account.id, account.isActive) : undefined}
              isActive={account.isActive}
              onEdit={canUpdate ? () => openForm(account) : undefined}
              extraItems={
                canUpdate && account.isActive ? (
                  <DropdownMenuItem disabled={testingId === account.id} onClick={() => void handleTest(account)}>
                    {testingId === account.id ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <PlugZap className="mr-2 h-4 w-4" />
                    )}
                    Testar conexão
                  </DropdownMenuItem>
                ) : undefined
              }
              onDelete={canDelete ? () => setDeleteDialog({ open: true, id: account.id }) : undefined}
            />
          )
        },
      },
    ]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showUsers, canUpdate, canDelete, testingId, handleToggleStatus, setDeleteDialog, setEditDialog])

  const statusItems = [
    { value: ALL, label: "Todas" },
    { value: "active", label: "Ativas" },
    { value: "inactive", label: "Inativas" },
  ]

  const filterPanel = (
    <DataTableFilterPanel
      onApply={() => pushParams({ status: status || undefined, page: 1 })}
      onClear={() => {
        setStatus("")
        pushParams({ status: undefined, page: 1 })
      }}
    >
      <Field>
        <FieldLabel>Status</FieldLabel>
        <Select items={statusItems} value={status || ALL} onValueChange={(v) => setStatus(!v || v === ALL ? "" : v)}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {statusItems.map((item) => (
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
        title="Contas Rubeus"
        description="Contas da Rubeus salvas (senha criptografada) para entrar nas ferramentas Rubeus sem digitar e-mail e senha. Contas com autenticação de dois fatores não são suportadas."
      />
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
        searchPlaceholder="Buscar por nome ou e-mail..."
        searchDefaultValue={searchParams.get("search") ?? ""}
        onSearch={(v) => pushParams({ search: v || undefined, page: 1 })}
        emptyMessage="Nenhuma conta Rubeus salva."
        toolbarActions={
          canCreate ? (
            <Button
              onClick={() => {
                setDialogKey((k) => k + 1)
                setEditDialog({ open: true })
              }}
            >
              <Plus className="mr-2 h-4 w-4" /> Nova conta
            </Button>
          ) : undefined
        }
        filterPanel={filterPanel}
        sort={sort}
        onSortChange={onSortChange}
        sortableColumns={SORTABLE_COLUMNS}
      />

      <RubeusAccountFormDialog
        key={`form-${dialogKey}`}
        open={editDialog.open}
        onOpenChange={(open) => setEditDialog((d) => ({ ...d, open }))}
        account={editDialog.entity}
        onSaved={refresh}
      />
      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ open, id: deleteDialog.id })}
        title="Excluir conta Rubeus?"
        description="A conta e a senha salva são removidas. Quem a usava volta a digitar e-mail e senha para entrar na Rubeus."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => deleteDialog.id && handleDelete(deleteDialog.id)}
      />
    </>
  )
}
