"use client"

import { tbcLinkWarning } from "@/lib/url-safety"
import { WarningBadge } from "@/components/shared/warning-badge"
import {
  createTbc,
  deleteTbc,
  restoreTbc,
  updateTbc,
  bulkDeleteTbcs,
  setTbcStatus,
  testTbcConnection,
  testTbcConnectionById,
} from "@/actions/admin/tbcs"
import { ClientSelect } from "@/components/shared/client-select"
import { ColorBadge } from "@/components/shared/color-badge"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { DataTable } from "@/components/shared/data-table"
import { DataTableFilterPanel } from "@/components/shared/data-table-filter-panel"
import { EntityActionsCell } from "@/components/shared/entity-actions-cell"
import { PageHeader } from "@/components/shared/page-header"
import { createSelectColumn } from "@/components/shared/select-column"
import { TruncatedText } from "@/components/shared/truncated-text"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { PasswordInput } from "@/components/ui/password-input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useCrudTable } from "@/hooks/use-crud-table"
import { useHasPermission } from "@/hooks/use-permissions"
import { createTbcSchema, updateTbcSchema, type CreateTbcInput } from "@/schemas/tbc.schema"
import type { TbcRow } from "@/services/tbc.service"
import type { PaginationMeta } from "@/types/common"
import { zodResolver } from "@hookform/resolvers/zod"
import type { Client } from "@/generated/prisma/client"
import type { ColumnDef } from "@tanstack/react-table"
import { KeyRound, ListChecks, Loader2, Plus, ShieldCheck } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react"
import { Controller, useForm, type Resolver } from "react-hook-form"
import { toast } from "@/lib/toast"

interface TbcTableProps {
  data: TbcRow[]
  meta: PaginationMeta
  clients: Client[]
  filterClients: Client[]
}

const SORTABLE_COLUMNS = ["name", "link", "notRequiredLicense", "status"]

export function TbcTable({ data, meta, clients, filterClients }: TbcTableProps) {
  const {
    router,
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
  } = useCrudTable<TbcRow>({
    deleteAction: deleteTbc,
    restoreAction: restoreTbc,
    setStatusAction: setTbcStatus,
    deleteSuccessMessage: "TBC excluído com sucesso",
    restoreSuccessMessage: "TBC restaurado com sucesso",
  })
  const canCreate = useHasPermission("tbcs", "create")
  const canUpdate = useHasPermission("tbcs", "update")
  const canDelete = useHasPermission("tbcs", "delete")
  const canSeeChecklist = useHasPermission("tbc_checklist", "read")
  const canValidatePermissions = useHasPermission("tbc_permissions", "read")
  const [loading, setLoading] = useState(false)
  const [clientFilter, setClientFilter] = useState(searchParams.get("clientId") || "")
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "")
  const [noLicenseFilter, setNoLicenseFilter] = useState(searchParams.get("notRequiredLicense") || "")
  const [changePassword, setChangePassword] = useState(false)
  const [validating, setValidating] = useState(false)
  const [validatingRowId, setValidatingRowId] = useState<string | null>(null)

  // The row menu closes on click, so the item's own spinner is never seen: a loading toast carries the
  // feedback until the connection test answers.
  async function handleValidateRow(tbc: TbcRow) {
    setValidatingRowId(tbc.id)
    const toastId = toast.loading(`Validando conexão com "${tbc.name}"...`)
    try {
      const result = await testTbcConnectionById(tbc.id)
      if (result.success) {
        toast.success(`Conexão com "${tbc.name}" validada com sucesso`, { id: String(toastId) })
      } else {
        toast.error(result.error || `Falha ao validar conexão com "${tbc.name}"`, { id: String(toastId) })
      }
    } catch {
      toast.error(`Falha ao validar conexão com "${tbc.name}"`, { id: String(toastId) })
    } finally {
      setValidatingRowId(null)
    }
  }

  // Same for "Validar permissões": the route takes a moment to render, so a loading toast stays up until
  // the navigation transition ends (or the table unmounts because the new page is already showing).
  const [isNavigatingPerms, startNavigatingPerms] = useTransition()
  const [navigatingPermsId, setNavigatingPermsId] = useState<string | null>(null)
  const navToastId = useRef<string | number | null>(null)

  const handleOpenPermissions = useCallback(
    (tbc: TbcRow) => {
      setNavigatingPermsId(tbc.id)
      navToastId.current = toast.loading(`Abrindo a validação de permissões de "${tbc.name}"...`)
      startNavigatingPerms(() => router.push(`/totvs/tbcs/${tbc.id}/permissoes`))
    },
    [router]
  )

  useEffect(() => {
    if (!isNavigatingPerms && navToastId.current !== null) {
      toast.dismiss(navToastId.current)
      navToastId.current = null
      setNavigatingPermsId(null)
    }
  }, [isNavigatingPerms])

  useEffect(
    () => () => {
      if (navToastId.current !== null) toast.dismiss(navToastId.current)
    },
    []
  )

  const form = useForm<CreateTbcInput>({
    mode: "onChange",
    resolver: zodResolver(editDialog.entity ? updateTbcSchema : createTbcSchema) as Resolver<CreateTbcInput>,
    values: editDialog.entity
      ? {
          clientId: editDialog.entity.clientId,
          name: editDialog.entity.name,
          link: editDialog.entity.link,
          user: editDialog.entity.user,
          password: "",
          notRequiredLicense: editDialog.entity.notRequiredLicense,
          status: editDialog.entity.status,
        }
      : { clientId: "", name: "", link: "", user: "", password: "", notRequiredLicense: false, status: true },
  })

  async function onSubmit(data: CreateTbcInput) {
    if (editDialog.entity && changePassword && !data.password) {
      form.setError("password", { message: "Senha é obrigatória" })
      return
    }
    // The stored password is sent as Basic auth to whatever host the link points to — pointing an
    // existing TBC at a new host must not silently hand it the saved credentials.
    if (editDialog.entity && data.link !== editDialog.entity.link && !data.password) {
      setChangePassword(true)
      form.setError("password", { message: "Ao alterar o link do TBC, informe a senha novamente" })
      return
    }
    setLoading(true)
    const formData = new FormData()
    Object.entries(data).forEach(([key, value]) => {
      if (value !== undefined) formData.append(key, String(value))
    })

    const result = editDialog.entity ? await updateTbc(editDialog.entity.id, formData) : await createTbc(formData)

    if (result.success) {
      toast.success(editDialog.entity ? "TBC atualizado" : "TBC criado")
      form.reset()
      setEditDialog({ open: false })
      refresh()
    } else {
      toast.error(result.error || "Erro ao salvar")
    }
    setLoading(false)
  }

  function handleCancel() {
    form.reset()
    setChangePassword(false)
    setEditDialog({ open: false })
  }

  async function handleValidate() {
    const values = form.getValues()
    setValidating(true)
    const formData = new FormData()
    formData.append("link", values.link)
    formData.append("user", values.user)
    formData.append("password", values.password)
    formData.append("notRequiredLicense", String(values.notRequiredLicense ?? false))

    const result = await testTbcConnection(formData)
    if (result.success) {
      toast.success("Conexão validada com sucesso")
    } else {
      toast.error(result.error || "Falha ao validar conexão")
    }
    setValidating(false)
  }

  const watchedFields = form.watch(["clientId", "name", "link", "user", "password"])

  const linkWarning = tbcLinkWarning(watchedFields[2] ?? "")
  const [watchedClientId, watchedName, watchedLink, watchedUser, watchedPassword] = watchedFields
  const coreFieldsFilled = !!watchedClientId && !!watchedName && !!watchedLink && !!watchedUser
  const isEditingWithoutPasswordChange = !!editDialog.entity && !changePassword
  const canSubmit = coreFieldsFilled && (isEditingWithoutPasswordChange || !!watchedPassword)
  const canValidate = coreFieldsFilled && !!watchedPassword

  const columns: ColumnDef<TbcRow>[] = useMemo(() => {
    const columns: ColumnDef<TbcRow>[] = [
      createSelectColumn<TbcRow>(),
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => {
          const status = row.getValue("status") as boolean
          return <Badge variant={status ? "success" : "destructive"}>{status ? "Ativo" : "Inativo"}</Badge>
        },
      },
      {
        id: "clientName",
        header: "Cliente",
        cell: ({ row }) =>
          row.original.client ? (
            <ColorBadge label={row.original.client.name} color={row.original.client.color} solid />
          ) : (
            "-"
          ),
      },
      {
        accessorKey: "name",
        header: "Nome",
        cell: ({ row }) => <TruncatedText text={row.original.name} />,
      },
      {
        accessorKey: "link",
        header: "Link",
        cell: ({ row }) => {
          const warning = tbcLinkWarning(row.original.link)
          return (
            <div className="flex min-w-0 items-center gap-2 max-md:flex-wrap">
              <div className="min-w-0">
                <TruncatedText text={row.original.link} />
              </div>
              {warning && <WarningBadge label={warning.label} hint={warning.message} />}
            </div>
          )
        },
      },
      {
        accessorKey: "notRequiredLicense",
        header: "Não consumir licença",
        cell: ({ row }) => {
          const value = row.getValue("notRequiredLicense") as boolean
          return (
            <Badge
              className={
                value
                  ? "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100"
                  : "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-100"
              }
            >
              {value ? "Sim" : "Não"}
            </Badge>
          )
        },
      },
    ]

    const actionsColumn: ColumnDef<TbcRow> = {
      id: "actions",
      cell: ({ row }) => (
        <EntityActionsCell
          onEdit={canUpdate ? () => setEditDialog({ open: true, entity: row.original }) : undefined}
          onDelete={canDelete ? () => setDeleteDialog({ open: true, id: row.original.id }) : undefined}
          onToggleStatus={canUpdate ? () => handleToggleStatus(row.original.id, row.original.status) : undefined}
          isActive={row.original.status}
          extraItems={
            <>
              <DropdownMenuItem
                onClick={() => handleValidateRow(row.original)}
                disabled={validatingRowId === row.original.id}
              >
                {validatingRowId === row.original.id ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4 mr-2" />
                )}
                Validar TBC
              </DropdownMenuItem>
              {canSeeChecklist && (
                <DropdownMenuItem onClick={() => router.push(`/totvs/tbcs/${row.original.id}/checklist`)}>
                  <ListChecks className="h-4 w-4 mr-2" />
                  Checklist
                </DropdownMenuItem>
              )}
              {canValidatePermissions && (
                <DropdownMenuItem
                  onClick={() => handleOpenPermissions(row.original)}
                  disabled={isNavigatingPerms && navigatingPermsId === row.original.id}
                >
                  {isNavigatingPerms && navigatingPermsId === row.original.id ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <KeyRound className="h-4 w-4 mr-2" />
                  )}
                  Validar permissões
                </DropdownMenuItem>
              )}
            </>
          }
        />
      ),
    }
    columns.push(actionsColumn)
    return columns
  }, [
    canUpdate,
    canDelete,
    canSeeChecklist,
    canValidatePermissions,
    setEditDialog,
    setDeleteDialog,
    handleToggleStatus,
    validatingRowId,
    router,
    isNavigatingPerms,
    navigatingPermsId,
    handleOpenPermissions,
  ])

  const newDialog = (
    <Dialog
      open={editDialog.open}
      onOpenChange={(open) => {
        setEditDialog({ open, entity: open ? editDialog.entity : undefined })
        if (!open) {
          form.reset()
          setChangePassword(false)
        }
      }}
    >
      <DialogTrigger
        render={
          <Button>
            <Plus className="h-4 w-4 mr-2" /> Novo TBC
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editDialog.entity ? "Editar TBC" : "Novo TBC"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <DialogBody>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="flex items-center gap-2">
                <Controller
                  control={form.control}
                  name="status"
                  render={({ field }) => (
                    <>
                      <Checkbox
                        id="status"
                        checked={field.value ?? true}
                        onCheckedChange={(value) => field.onChange(!!value)}
                      />
                      <Label htmlFor="status">{field.value ? "Ativado" : "Desativado"}</Label>
                    </>
                  )}
                />
              </div>
              <div className="flex items-center gap-2">
                <Controller
                  control={form.control}
                  name="notRequiredLicense"
                  render={({ field }) => (
                    <>
                      <Checkbox
                        id="notRequiredLicense"
                        checked={field.value ?? false}
                        onCheckedChange={(value) => field.onChange(!!value)}
                      />
                      <Label htmlFor="notRequiredLicense">Não consumir licença</Label>
                    </>
                  )}
                />
              </div>
            </div>
            <Field>
              <FieldLabel htmlFor="clientId">Cliente</FieldLabel>
              <ClientSelect
                id="clientId"
                searchable
                clients={clients}
                value={form.watch("clientId")}
                onValueChange={(v) => form.setValue("clientId", v, { shouldValidate: true })}
                invalid={!!form.formState.errors.clientId}
              />
              <FieldError errors={[form.formState.errors.clientId]} />
            </Field>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="name">Nome</FieldLabel>
                <Input
                  id="name"
                  className="w-full"
                  {...form.register("name")}
                  placeholder="Nome do TBC"
                  aria-invalid={!!form.formState.errors.name}
                />
                <FieldError errors={[form.formState.errors.name]} />
              </Field>
              <Field>
                <FieldLabel htmlFor="link">Link</FieldLabel>
                <Input
                  id="link"
                  className="w-full"
                  {...form.register("link")}
                  placeholder="https://tbc.exemplo.com"
                  aria-invalid={!!form.formState.errors.link}
                />
                <FieldError errors={[form.formState.errors.link]} />
                {linkWarning && !form.formState.errors.link && (
                  <p className="text-xs text-amber-700 dark:text-amber-300">{linkWarning.message}</p>
                )}
              </Field>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="user">Usuário</FieldLabel>
                <Input
                  id="user"
                  className="w-full"
                  {...form.register("user")}
                  placeholder="Usuário de acesso"
                  aria-invalid={!!form.formState.errors.user}
                />
                <FieldError errors={[form.formState.errors.user]} />
              </Field>
              {editDialog.entity && !changePassword ? (
                <Field>
                  <FieldLabel>Senha</FieldLabel>
                  <Button type="button" variant="outline" className="w-full" onClick={() => setChangePassword(true)}>
                    Alterar senha
                  </Button>
                </Field>
              ) : (
                <Field>
                  <FieldLabel htmlFor="password">{editDialog.entity ? "Nova Senha" : "Senha"}</FieldLabel>
                  <Controller
                    control={form.control}
                    name="password"
                    render={({ field }) => (
                      <PasswordInput
                        id="password"
                        className="w-full"
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        placeholder={editDialog.entity ? "Digite a nova senha" : "Senha de acesso"}
                        aria-invalid={!!form.formState.errors.password}
                      />
                    )}
                  />
                  <FieldError errors={[form.formState.errors.password]} />
                </Field>
              )}
            </div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={handleCancel} disabled={loading}>
              Cancelar
            </Button>
            <Button type="button" variant="outline" onClick={handleValidate} disabled={validating || !canValidate}>
              {validating && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Validar TBC
            </Button>
            <Button type="submit" disabled={loading || !canSubmit}>
              {loading && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Salvar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )

  const filterPanel = (
    <DataTableFilterPanel
      onApply={() =>
        pushParams({
          clientId: clientFilter || undefined,
          status: statusFilter || undefined,
          notRequiredLicense: noLicenseFilter || undefined,
          page: 1,
        })
      }
      onClear={() => {
        setClientFilter("")
        setStatusFilter("")
        setNoLicenseFilter("")
        pushParams({ clientId: undefined, status: undefined, notRequiredLicense: undefined, page: 1 })
      }}
    >
      <Field>
        <FieldLabel>Clientes</FieldLabel>
        <ClientSelect clients={filterClients} value={clientFilter} onValueChange={setClientFilter} emptyLabel="Todos" />
      </Field>
      <Field>
        <FieldLabel>Ativo</FieldLabel>
        <Select
          items={[
            { value: "all", label: "Todos" },
            { value: "true", label: "Sim" },
            { value: "false", label: "Não" },
          ]}
          value={statusFilter || "all"}
          onValueChange={(v) => setStatusFilter(v === "all" || !v ? "" : v)}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Todos" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            <SelectItem value="true">Sim</SelectItem>
            <SelectItem value="false">Não</SelectItem>
          </SelectContent>
        </Select>
      </Field>
      <Field>
        <FieldLabel>Utiliza métodos sem licenças</FieldLabel>
        <Select
          items={[
            { value: "all", label: "Todos" },
            { value: "true", label: "Sim" },
            { value: "false", label: "Não" },
          ]}
          value={noLicenseFilter || "all"}
          onValueChange={(v) => setNoLicenseFilter(v === "all" || !v ? "" : v)}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Todos" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            <SelectItem value="true">Sim</SelectItem>
            <SelectItem value="false">Não</SelectItem>
          </SelectContent>
        </Select>
      </Field>
    </DataTableFilterPanel>
  )

  return (
    <>
      <PageHeader title="TBCs" description="Gerenciar TBCs" />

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
        searchPlaceholder="Buscar por nome ou link..."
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
                action: bulkDeleteTbcs,
                onSuccess: () => refresh(),
              }
        }
      />

      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ open, id: deleteDialog.id })}
        title="Excluir TBC"
        description="Tem certeza que deseja excluir este TBC? Esta ação pode ser revertida posteriormente."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => deleteDialog.id && handleDelete(deleteDialog.id)}
      />
    </>
  )
}
