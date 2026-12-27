"use client"

import { useCallback, useMemo, useState } from "react"
import { format } from "date-fns"
import { useRouter } from "next/navigation"
import type { ColumnDef } from "@tanstack/react-table"
import { DataTable } from "@/components/shared/data-table"
import { DataTableFilterPanel } from "@/components/shared/data-table-filter-panel"
import { PageHeader } from "@/components/shared/page-header"
import { UserAccessDialog } from "@/components/users/user-access-dialog"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { EntityActionsCell } from "@/components/shared/entity-actions-cell"
import { createSelectColumn } from "@/components/shared/select-column"
import { TruncatedText } from "@/components/shared/truncated-text"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Plus, Building2, Loader2, KeyRound, Copy, Check, Share2, ShieldOff, Eye } from "lucide-react"
import { ClientAccessPicker } from "./client-access-picker"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import {
  deleteUser,
  restoreUser,
  bulkDeleteUsers,
  setUserStatus,
  setUserClients,
  resetUserPassword,
  removeUserTwoFactor,
} from "@/actions/admin/users"
import { UserForm } from "./user-form"
import { useCrudTable } from "@/hooks/use-crud-table"
import { useHasPermission } from "@/hooks/use-permissions"
import { toast } from "@/lib/toast"
import type { User, Client } from "@/generated/prisma/client"
import type { PaginationMeta } from "@/types/common"
import { Field, FieldLabel } from "@/components/ui/field"
import { WithTooltip } from "@/components/shared/with-tooltip"

interface UserRow extends Omit<User, "password"> {
  allowedClients: { id: string; name: string }[]
  /** Branch restrictions inside the released clients (none for a client = every branch of it). */
  allowedBranches: { id: string; name: string; clientId: string }[]
  /** Custom roles on top of the profile's system role. */
  extraRoles: { id: string; name: string }[]
}

interface UsersTableProps {
  data: UserRow[]
  meta: PaginationMeta
  clients: Client[]
  /** Branches of the organization, for the branch restriction in the form; empty when they can't edit users. */
  branches?: { id: string; name: string; clientId: string }[]
  /** Custom roles the signed-in user may add to someone; empty when they can't edit users. */
  roles: { id: string; name: string; description: string | null; assignable: boolean }[]
  /** Admin only: shows "Liberar registros" (templates, report rules, sheet syncs, accounts… for one user). */
  canReleaseRecords?: boolean
}

const SORTABLE_COLUMNS = ["name", "email", "role", "status"]

export function UsersTable({ data, meta, clients, branches, roles, canReleaseRecords = false }: UsersTableProps) {
  const {
    searchParams,
    deleteDialog,
    setDeleteDialog,
    editDialog,
    setEditDialog,
    pushParams,
    handleDelete,
    handleToggleStatus,
    sort,
    onSortChange,
    refresh,
    isPending,
    optimisticRows,
  } = useCrudTable<UserRow>({
    deleteAction: deleteUser,
    restoreAction: restoreUser,
    setStatusAction: setUserStatus,
    deleteSuccessMessage: "Usuário excluído com sucesso",
    restoreSuccessMessage: "Usuário restaurado com sucesso",
    defaultSort: { field: "name", direction: "asc" },
  })
  const router = useRouter()
  const canCreate = useHasPermission("users", "create")
  const canUpdate = useHasPermission("users", "update")
  const canDelete = useHasPermission("users", "delete")
  const [roleFilter, setRoleFilter] = useState(searchParams.get("role") || "")
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "")
  const [clientsDialog, setClientsDialog] = useState<{
    open: boolean
    userId?: string
    userName?: string
    selected: string[]
  }>({
    open: false,
    selected: [],
  })
  const [savingClients, setSavingClients] = useState(false)
  const [resetConfirm, setResetConfirm] = useState<{ open: boolean; id?: string; name?: string }>({ open: false })
  const [resetResult, setResetResult] = useState<{ open: boolean; tempPassword?: string }>({ open: false })
  const [resettingPassword, setResettingPassword] = useState(false)
  const [copied, setCopied] = useState(false)

  async function handleConfirmReset() {
    if (!resetConfirm.id) return
    setResettingPassword(true)
    const result = await resetUserPassword(resetConfirm.id)
    if (result.success) {
      setResetConfirm({ open: false })
      setResetResult({ open: true, tempPassword: result.temporaryPassword })
    } else {
      toast.error(result.error || "Erro ao redefinir senha")
    }
    setResettingPassword(false)
  }

  const [twoFactorReset, setTwoFactorReset] = useState<{ open: boolean; id?: string; name?: string }>({ open: false })

  const [accessTarget, setAccessTarget] = useState<{ id: string; name: string } | null>(null)

  async function handleRemoveTwoFactor() {
    if (!twoFactorReset.id) return
    const result = await removeUserTwoFactor(twoFactorReset.id)
    if (result.success) toast.success("Verificação em duas etapas removida")
    else toast.error(("error" in result && result.error) || "Erro ao remover")
    setTwoFactorReset({ open: false })
  }

  async function handleCopyTempPassword() {
    if (!resetResult.tempPassword) return
    await navigator.clipboard.writeText(resetResult.tempPassword)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const openClientsDialog = useCallback((user: UserRow) => {
    setClientsDialog({
      open: true,
      userId: user.id,
      userName: user.name,
      selected: user.allowedClients.map((c) => c.id),
    })
  }, [])

  async function handleSaveClients() {
    if (!clientsDialog.userId) return
    setSavingClients(true)
    const result = await setUserClients(clientsDialog.userId, clientsDialog.selected)
    if (result.success) {
      toast.success("Clientes atualizados")
      setClientsDialog({ open: false, selected: [] })
      refresh()
    } else {
      toast.error(result.error || "Erro ao salvar")
    }
    setSavingClients(false)
  }

  const columns: ColumnDef<UserRow>[] = useMemo(() => {
    const columns: ColumnDef<UserRow>[] = [
      createSelectColumn<UserRow>(),
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => {
          const status = row.getValue("status") as boolean
          return <Badge variant={status ? "success" : "destructive"}>{status ? "Ativo" : "Inativo"}</Badge>
        },
      },
      {
        accessorKey: "name",
        header: "Nome",
        cell: ({ row }) => <TruncatedText text={row.original.name} />,
      },
      {
        accessorKey: "email",
        header: "E-mail",
      },
      {
        accessorKey: "role",
        header: "Perfil",
        cell: ({ row }) => {
          const role = row.getValue("role") as string
          const variants: Record<string, string> = {
            ADMIN: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-100",
            MANAGER: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-100",
            USER: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100",
          }
          return <Badge className={variants[role] || ""}>{role}</Badge>
        },
      },
      {
        accessorKey: "lastAccessAt",
        header: "Último acesso",
        cell: ({ row }) =>
          row.original.lastAccessAt ? (
            <span className="whitespace-nowrap text-sm">{format(row.original.lastAccessAt, "dd/MM/yyyy HH:mm")}</span>
          ) : (
            <span className="text-sm text-muted-foreground">—</span>
          ),
      },
      {
        id: "allowedClients",
        header: "Clientes",
        cell: ({ row }) => {
          const allowed = row.original.allowedClients
          if (allowed.length === 0) return <span className="text-muted-foreground text-sm">Nenhum</span>
          const shown = allowed.slice(0, 2)
          const rest = allowed.length - shown.length
          return (
            <div className="flex flex-wrap items-center gap-1">
              {shown.map((c) => (
                <Badge key={c.id} variant="outline">
                  {c.name}
                </Badge>
              ))}
              {rest > 0 && <Badge variant="outline">+{rest}</Badge>}
            </div>
          )
        },
      },
    ]

    const actionsColumn: ColumnDef<UserRow> = {
      id: "actions",
      cell: ({ row }) => (
        <EntityActionsCell
          onEdit={canUpdate ? () => setEditDialog({ open: true, entity: row.original }) : undefined}
          onDelete={canDelete ? () => setDeleteDialog({ open: true, id: row.original.id }) : undefined}
          onToggleStatus={canUpdate ? () => handleToggleStatus(row.original.id, row.original.status) : undefined}
          isActive={row.original.status}
          extraItems={
            canUpdate && (
              <>
                <DropdownMenuItem onClick={() => setAccessTarget({ id: row.original.id, name: row.original.name })}>
                  <Eye className="h-4 w-4 mr-2" /> Ver acessos
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => openClientsDialog(row.original)}>
                  <Building2 className="h-4 w-4 mr-2" /> Clientes
                </DropdownMenuItem>
                {canReleaseRecords && (
                  <DropdownMenuItem onClick={() => router.push(`/admin/users/${row.original.id}/records`)}>
                    <Share2 className="h-4 w-4 mr-2" /> Liberar registros
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  onClick={() => setResetConfirm({ open: true, id: row.original.id, name: row.original.name })}
                >
                  <KeyRound className="h-4 w-4 mr-2" /> Redefinir senha
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setTwoFactorReset({ open: true, id: row.original.id, name: row.original.name })}>
                  <ShieldOff className="h-4 w-4 mr-2" /> Remover duas etapas
                </DropdownMenuItem>
              </>
            )
          }
        />
      ),
    }
    if (canUpdate || canDelete) columns.push(actionsColumn)
    return columns
  }, [
    canUpdate,
    canDelete,
    canReleaseRecords,
    router,
    setEditDialog,
    setDeleteDialog,
    handleToggleStatus,
    openClientsDialog,
    setResetConfirm,
    setTwoFactorReset,
    setAccessTarget,
  ])

  const newDialog = (
    <Dialog
      open={editDialog.open}
      onOpenChange={(open) => setEditDialog({ open, entity: open ? editDialog.entity : undefined })}
    >
      <DialogTrigger
        render={
          <Button>
            <Plus className="h-4 w-4 mr-2" /> Novo Usuário
          </Button>
        }
      />
      <DialogContent size={canUpdate ? "md" : "sm"}>
        <DialogHeader>
          <DialogTitle>{editDialog.entity ? "Editar Usuário" : "Novo Usuário"}</DialogTitle>
        </DialogHeader>
        <UserForm
          key={editDialog.entity?.id ?? "new"}
          user={editDialog.entity}
          clients={canUpdate ? clients : undefined}
          branches={canUpdate ? branches : undefined}
          roles={canUpdate ? roles : undefined}
          onSuccess={() => {
            setEditDialog({ open: false })
            refresh()
          }}
          onCancel={() => setEditDialog({ open: false })}
        />
      </DialogContent>
    </Dialog>
  )

  const filterPanel = (
    <DataTableFilterPanel
      onApply={() => pushParams({ role: roleFilter || undefined, status: statusFilter || undefined, page: 1 })}
      onClear={() => {
        setRoleFilter("")
        setStatusFilter("")
        pushParams({ role: undefined, status: undefined, page: 1 })
      }}
    >
      <Field>
        <FieldLabel>Perfil</FieldLabel>
        <Select
          items={[
            { value: "all", label: "Todos" },
            { value: "ADMIN", label: "Administrador" },
            { value: "MANAGER", label: "Gerente" },
            { value: "USER", label: "Usuário" },
          ]}
          value={roleFilter || "all"}
          onValueChange={(v) => setRoleFilter(v === "all" || !v ? "" : v)}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Todos" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            <SelectItem value="ADMIN">Administrador</SelectItem>
            <SelectItem value="MANAGER">Gerente</SelectItem>
            <SelectItem value="USER">Usuário</SelectItem>
          </SelectContent>
        </Select>
      </Field>
      <Field>
        <FieldLabel>Status</FieldLabel>
        <Select
          items={[
            { value: "all", label: "Todos" },
            { value: "true", label: "Ativo" },
            { value: "false", label: "Inativo" },
          ]}
          value={statusFilter || "all"}
          onValueChange={(v) => setStatusFilter(v === "all" || !v ? "" : v)}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Todos" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            <SelectItem value="true">Ativo</SelectItem>
            <SelectItem value="false">Inativo</SelectItem>
          </SelectContent>
        </Select>
      </Field>
    </DataTableFilterPanel>
  )

  return (
    <>
      <PageHeader title="Usuários" description="Gerenciar usuários do sistema" />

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
        onSearch={(v) => pushParams({ search: v || undefined, page: 1 })}
        toolbarActions={canCreate ? newDialog : undefined}
        filterPanel={filterPanel}
        sort={sort}
        onSortChange={onSortChange}
        sortableColumns={SORTABLE_COLUMNS}
        bulkDelete={
          !canDelete
            ? undefined
            : {
                getId: (row) => row.id,
                getRowLabel: (row) => row.name,
                action: bulkDeleteUsers,
                onSuccess: () => refresh(),
              }
        }
      />

      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ open, id: deleteDialog.id })}
        title="Excluir Usuário"
        description="Tem certeza que deseja excluir este usuário? Esta ação pode ser revertida posteriormente."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => deleteDialog.id && handleDelete(deleteDialog.id)}
      />

      <ConfirmDialog
        open={resetConfirm.open}
        onOpenChange={(open) => setResetConfirm({ open, id: resetConfirm.id, name: resetConfirm.name })}
        title="Redefinir senha"
        description={`Uma senha temporária será gerada para ${resetConfirm.name ?? "este usuário"}, que precisará defini-la novamente no próximo login. Continuar?`}
        confirmLabel="Redefinir"
        loadingLabel="Redefinindo..."
        loading={resettingPassword}
        onConfirm={handleConfirmReset}
      />
      {accessTarget && <UserAccessDialog user={accessTarget} onClose={() => setAccessTarget(null)} />}
      <ConfirmDialog
        open={twoFactorReset.open}
        onOpenChange={(open) => setTwoFactorReset((prev) => ({ ...prev, open }))}
        title="Remover duas etapas"
        description={`${twoFactorReset.name ?? "Este usuário"} precisará cadastrar o aplicativo autenticador de novo (use quando perder o celular). Continuar?`}
        confirmLabel="Remover"
        onConfirm={handleRemoveTwoFactor}
      />

      <Dialog
        open={resetResult.open}
        dirty={false}
        onOpenChange={(open) => setResetResult({ open, tempPassword: open ? resetResult.tempPassword : undefined })}
      >
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Senha temporária gerada</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm text-muted-foreground">
              Repasse esta senha ao usuário. Ela só é exibida uma vez e precisará ser trocada no próximo login.
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 rounded-md border bg-muted px-3 py-2 font-jetbrains text-sm">
                {resetResult.tempPassword}
              </code>
              <WithTooltip label="Copiar senha temporária">
                <Button
                  aria-label="Copiar senha temporária"
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={handleCopyTempPassword}
                >
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                </Button>
              </WithTooltip>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" onClick={() => setResetResult({ open: false })}>
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={clientsDialog.open} onOpenChange={(open) => setClientsDialog({ ...clientsDialog, open })}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Clientes de {clientsDialog.userName}</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm text-muted-foreground">
              Selecione os clientes que este usuário pode acessar. Sem clientes selecionados, o usuário não visualiza
              filtros para backup, contratos, TBCs ou backups de nenhum cliente.
            </p>
            <ClientAccessPicker
              clients={clients}
              value={clientsDialog.selected}
              onChange={(selected) => setClientsDialog((prev) => ({ ...prev, selected }))}
            />
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setClientsDialog({ open: false, selected: [] })}
              disabled={savingClients}
            >
              Cancelar
            </Button>
            <Button type="button" onClick={handleSaveClients} disabled={savingClients}>
              {savingClients && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
