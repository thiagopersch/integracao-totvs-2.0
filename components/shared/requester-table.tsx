"use client"

import { missingContact } from "@/lib/missing-contact"
import { WarningBadge } from "@/components/shared/warning-badge"
import { useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { useForm, Controller, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { DataTable } from "@/components/shared/data-table"
import { DataTableFilterPanel } from "@/components/shared/data-table-filter-panel"
import { PageHeader } from "@/components/shared/page-header"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { EntityActionsCell } from "@/components/shared/entity-actions-cell"
import { createSelectColumn } from "@/components/shared/select-column"
import { ColorBadge } from "@/components/shared/color-badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Field, FieldLabel, FieldError } from "@/components/ui/field"
import { Checkbox } from "@/components/ui/checkbox"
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
import { Plus, Loader2 } from "lucide-react"
import {
  deleteRequester,
  createRequester,
  updateRequester,
  bulkDeleteRequesters,
  setRequesterStatus,
} from "@/actions/requesters"
import { createRequesterSchema, updateRequesterSchema, type CreateRequesterInput } from "@/schemas/requester.schema"
import { formatPhone } from "@/lib/masks"
import { toast } from "@/lib/toast"
import { useCrudTable } from "@/hooks/use-crud-table"
import { useHasPermission } from "@/hooks/use-permissions"
import type { RequesterWithClients } from "@/services/requester.service"
import type { ClientSelectOption } from "@/components/shared/client-select"
import { MultiSelect } from "@/components/ui/multi-select"
import { BadgeList } from "@/components/shared/badge-list"
import { randomColor } from "@/lib/colors"
import { branchItems, pruneBranchIds, type BranchOption } from "@/lib/branches"
import type { PaginationMeta } from "@/types/common"

type Requester = RequesterWithClients

interface RequesterTableProps {
  data: Requester[]
  meta: PaginationMeta
  clients: ClientSelectOption[]
  branches: BranchOption[]
}

const SORTABLE_COLUMNS = ["name", "email", "phone", "status"]

export function RequesterTable({ data, meta, clients, branches }: RequesterTableProps) {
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
  } = useCrudTable<Requester>({
    deleteAction: deleteRequester,
    setStatusAction: setRequesterStatus,
    deleteSuccessMessage: "Solicitante excluído com sucesso",
    defaultSort: { field: "name", direction: "asc" },
  })
  const canCreate = useHasPermission("requesters", "create")
  const canUpdate = useHasPermission("requesters", "update")
  const canDelete = useHasPermission("requesters", "delete")
  const [loading, setLoading] = useState(false)
  const [newColor, setNewColor] = useState(randomColor)
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "")

  const [branchFilter, setBranchFilter] = useState<string[]>(() => (searchParams.get("branchId") || "").split(",").filter(Boolean))
  const [clientFilter, setClientFilter] = useState<string[]>(() => (searchParams.get("clientId") || "").split(",").filter(Boolean))
  const filterBranchItems = branchItems(branches, clients, clientFilter)

  const form = useForm<CreateRequesterInput>({
    mode: "onChange",
    resolver: zodResolver(
      editDialog.entity ? updateRequesterSchema : createRequesterSchema
    ) as Resolver<CreateRequesterInput>,
    values: editDialog.entity
      ? {
          name: editDialog.entity.name,
          email: editDialog.entity.email || "",
          phone: formatPhone(editDialog.entity.phone),
          status: editDialog.entity.status,
          color: editDialog.entity.color,
          clientIds: editDialog.entity.requesterClients.map((rc) => rc.client.id),
          branchIds: editDialog.entity.requesterBranches.map((rb) => rb.branch.id),
        }
      : { name: "", email: "", phone: "", status: true, color: newColor, clientIds: [], branchIds: [] },
  })
  const clientIds = form.watch("clientIds") || []
  const branchIds = form.watch("branchIds") || []
  // Only the branches of the picked clients; inactive ones stay listed while still marked.
  const branchOptions = clientIds.length ? branchItems(branches.filter((b) => b.status || branchIds.includes(b.id)), clients, clientIds) : []

  function handleClientsChange(values: string[]) {
    const previousFirst = form.getValues("clientIds")?.[0]
    form.setValue("clientIds", values, { shouldValidate: true })
    form.setValue("branchIds", values.length ? pruneBranchIds(form.getValues("branchIds") || [], branches, values) : [])
    // Starts from the first client's color (only when that one changes, so adding more clients keeps it);
    // the color field stays editable.
    const first = clients.find((c) => c.id === values[0])
    if (first && first.id !== previousFirst) form.setValue("color", first.color, { shouldDirty: true })
  }

  async function onSubmit(data: CreateRequesterInput) {
    setLoading(true)
    const formData = new FormData()
    Object.entries(data).forEach(([key, value]) => {
      if (Array.isArray(value)) value.forEach((v) => formData.append(key, v))
      else if (value !== undefined) formData.append(key, String(value))
    })
    // Sent even when empty: an absent field means "keep the saved branches" to the server.
    if (!data.branchIds?.length) formData.append("branchIds", "")

    const result = editDialog.entity
      ? await updateRequester(editDialog.entity.id, formData)
      : await createRequester(formData)

    if (result.success) {
      toast.success(editDialog.entity ? "Solicitante atualizado" : "Solicitante criado")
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
    setEditDialog({ open: false })
  }

  const columns: ColumnDef<Requester>[] = useMemo(() => {
    const columns: ColumnDef<Requester>[] = [
      createSelectColumn<Requester>(),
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
        cell: ({ row }) => {
          const missing = missingContact(row.original)
          return (
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <ColorBadge label={row.original.name} color={row.original.color} />
              {missing && <WarningBadge label={missing} hint="Cadastro incompleto: edite para informar o contato." />}
            </div>
          )
        },
      },
      {
        id: "client",
        header: "Clientes",
        cell: ({ row }) => <BadgeList items={row.original.requesterClients.map(({ client }) => client)} max={3} />,
      },
      {
        id: "branches",
        header: "Filiais",
        cell: ({ row }) => {
          const links = row.original.requesterBranches
          return links.length ? <BadgeList items={links.map(({ branch }) => branch)} max={3} /> : <span className="text-muted-foreground">Todas</span>
        },
      },
      { accessorKey: "email", header: "E-mail", cell: ({ row }) => row.getValue("email") || "-" },
      { accessorKey: "phone", header: "Telefone", cell: ({ row }) => row.getValue("phone") || "-" },
    ]

    const actionsColumn: ColumnDef<Requester> = {
      id: "actions",
      cell: ({ row }) => (
        <EntityActionsCell
          onEdit={canUpdate ? () => setEditDialog({ open: true, entity: row.original }) : undefined}
          onDelete={canDelete ? () => setDeleteDialog({ open: true, id: row.original.id }) : undefined}
          onToggleStatus={canUpdate ? () => handleToggleStatus(row.original.id, row.original.status) : undefined}
          isActive={row.original.status}
        />
      ),
    }
    if (canUpdate || canDelete) columns.push(actionsColumn)
    return columns
  }, [canUpdate, canDelete, setEditDialog, setDeleteDialog, handleToggleStatus])

  const newDialog = (
    <Dialog
      open={editDialog.open}
      onOpenChange={(open) => {
        setEditDialog({ open, entity: open ? editDialog.entity : undefined })
        if (open && !editDialog.entity) setNewColor(randomColor())
        if (!open) form.reset()
      }}
    >
      <DialogTrigger
        render={
          <Button>
            <Plus className="h-4 w-4 mr-2" /> Novo Solicitante
          </Button>
        }
      />
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{editDialog.entity ? "Editar Solicitante" : "Novo Solicitante"}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <DialogBody>
            <div className="flex items-center gap-2">
              <Controller
                control={form.control}
                name="status"
                render={({ field }) => (
                  <Checkbox id="status" checked={field.value ?? true} onCheckedChange={(v) => field.onChange(!!v)} />
                )}
              />
              <Label htmlFor="status">Solicitante ativo</Label>
            </div>
            <Field>
              <FieldLabel htmlFor="name">Nome</FieldLabel>
              <Input
                id="name"
                {...form.register("name")}
                placeholder="Nome do solicitante"
                aria-invalid={!!form.formState.errors.name}
              />
              <FieldError errors={[form.formState.errors.name]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="clientIds">
                Clientes
                {clientIds.length > 0 && (
                  <span className="text-muted-foreground font-normal">({clientIds.length})</span>
                )}
              </FieldLabel>
              <MultiSelect
                items={clients.map((c) => ({ value: c.id, label: c.name, color: c.color }))}
                value={clientIds}
                onValueChange={handleClientsChange}
                placeholder="Selecione os clientes"
                searchPlaceholder="Buscar cliente..."
                emptyText="Nenhum cliente encontrado."
                className={form.formState.errors.clientIds ? "border-destructive" : undefined}
              />
              <FieldError errors={[form.formState.errors.clientIds]} />
            </Field>
            {branchOptions.length > 0 && (
              <Field>
                <FieldLabel htmlFor="branchIds">Filiais{branchIds.length > 0 && <span className="text-muted-foreground font-normal">({branchIds.length})</span>}</FieldLabel>
                <MultiSelect
                  items={branchOptions}
                  value={branchIds}
                  onValueChange={(v) => form.setValue("branchIds", v, { shouldValidate: true })}
                  placeholder="Todas as filiais"
                  searchPlaceholder="Buscar filial..."
                  emptyText="Nenhuma filial encontrada."
                />
                <p className="text-xs text-muted-foreground">Sem nenhuma marcada em um cliente, vale para todas as filiais dele.</p>
              </Field>
            )}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="email">E-mail</FieldLabel>
                <Input
                  id="email"
                  type="email"
                  {...form.register("email")}
                  placeholder="email@exemplo.com"
                  aria-invalid={!!form.formState.errors.email}
                />
                <FieldError errors={[form.formState.errors.email]} />
              </Field>
              <Field>
                <FieldLabel htmlFor="phone">Telefone</FieldLabel>
                <Controller
                  control={form.control}
                  name="phone"
                  render={({ field }) => (
                    <Input
                      id="phone"
                      inputMode="tel"
                      value={field.value ?? ""}
                      onChange={(e) => field.onChange(formatPhone(e.target.value))}
                      onBlur={field.onBlur}
                      placeholder="(00) 00000-0000"
                      aria-invalid={!!form.formState.errors.phone}
                    />
                  )}
                />
                <FieldError errors={[form.formState.errors.phone]} />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="color">Cor</FieldLabel>
              <Input
                id="color"
                type="color"
                className="h-10 p-1"
                style={{ width: "30%" }}
                {...form.register("color")}
              />
              <FieldError errors={[form.formState.errors.color]} />
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={handleCancel} disabled={loading}>
              Cancelar
            </Button>
            <Button type="submit" disabled={loading}>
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
          status: statusFilter || undefined,
          clientId: clientFilter.length ? clientFilter.join(",") : undefined,
          branchId: pruneBranchIds(branchFilter, branches, clientFilter).join(",") || undefined,
          page: 1,
        })
      }
      onClear={() => {
        setStatusFilter("")
        setClientFilter([])
        setBranchFilter([])
        pushParams({ status: undefined, clientId: undefined, branchId: undefined, page: 1 })
      }}
    >
      <Field>
        <FieldLabel>Clientes</FieldLabel>
        <MultiSelect
          items={clients.map((c) => ({ value: c.id, label: c.name, color: c.color }))}
          value={clientFilter}
          onValueChange={setClientFilter}
          placeholder="Todos"
          searchPlaceholder="Buscar cliente..."
        />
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
      {filterBranchItems.length > 0 && (
        <Field>
          <FieldLabel>Filiais</FieldLabel>
          <MultiSelect items={filterBranchItems} value={branchFilter} onValueChange={setBranchFilter} placeholder="Todas" searchPlaceholder="Buscar filial..." />
        </Field>
      )}
    </DataTableFilterPanel>
  )

  return (
    <>
      <PageHeader title="Solicitantes" description="Gerenciar solicitantes de demandas" />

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
                action: bulkDeleteRequesters,
                onSuccess: () => refresh(),
              }
        }
      />

      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ open, id: deleteDialog.id })}
        title="Excluir Solicitante"
        description="Tem certeza que deseja excluir este solicitante? Esta ação pode ser revertida posteriormente."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => deleteDialog.id && handleDelete(deleteDialog.id)}
      />
    </>
  )
}
