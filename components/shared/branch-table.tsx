"use client"

import { useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { useForm, useFieldArray, Controller, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { DataTable } from "@/components/shared/data-table"
import { DataTableFilterPanel } from "@/components/shared/data-table-filter-panel"
import { PageHeader } from "@/components/shared/page-header"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { EntityActionsCell } from "@/components/shared/entity-actions-cell"
import { createSelectColumn } from "@/components/shared/select-column"
import { ColorBadge } from "@/components/shared/color-badge"
import { ClientSelect, type ClientSelectOption } from "@/components/shared/client-select"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field, FieldLabel, FieldError } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Plus, Loader2, Trash2 } from "lucide-react"
import { bulkDeleteBranches, createBranch, deleteBranch, setBranchStatus, updateBranch } from "@/actions/branches"
import { createBranchSchema, type CreateBranchInput } from "@/schemas/branch.schema"
import { toast } from "@/lib/toast"
import { useCrudTable } from "@/hooks/use-crud-table"
import { useHasPermission } from "@/hooks/use-permissions"
import type { BranchWithClient } from "@/services/branch.service"
import { MultiSelect } from "@/components/ui/multi-select"
import { randomColor } from "@/lib/colors"
import type { PaginationMeta } from "@/types/common"
import { StatusSwitch } from "@/components/shared/status-switch"

type Branch = BranchWithClient

interface BranchTableProps {
  data: Branch[]
  meta: PaginationMeta
  clients: ClientSelectOption[]
}

const SORTABLE_COLUMNS = ["name", "client", "code", "status"]

export function BranchTable({ data, meta, clients }: BranchTableProps) {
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
  } = useCrudTable<Branch>({
    deleteAction: deleteBranch,
    setStatusAction: setBranchStatus,
    deleteSuccessMessage: "Filial excluída com sucesso",
    defaultSort: { field: "name", direction: "asc" },
  })
  const canCreate = useHasPermission("branches", "create")
  const canUpdate = useHasPermission("branches", "update")
  const canDelete = useHasPermission("branches", "delete")
  const [loading, setLoading] = useState(false)
  const [newColor, setNewColor] = useState(randomColor)
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "")
  const [clientFilter, setClientFilter] = useState<string[]>(() => (searchParams.get("clientId") || "").split(",").filter(Boolean))

  const form = useForm<CreateBranchInput>({
    mode: "onChange",
    resolver: zodResolver(createBranchSchema) as Resolver<CreateBranchInput>,
    values: editDialog.entity
      ? {
          clientId: editDialog.entity.clientId,
          name: editDialog.entity.name,
          code: editDialog.entity.code || "",
          color: editDialog.entity.color,
          status: editDialog.entity.status,
          crms: editDialog.entity.crms.map(({ id, ...crm }) => ({ crmId: id, ...crm })),
        }
      : { clientId: clientFilter.length === 1 ? clientFilter[0] : "", name: "", code: "", color: newColor, status: true, crms: [] },
  })
  const crms = useFieldArray({ control: form.control, name: "crms" })

  async function onSubmit(data: CreateBranchInput) {
    setLoading(true)
    const formData = new FormData()
    Object.entries(data).forEach(([key, value]) => {
      if (value !== undefined) formData.append(key, key === "crms" ? JSON.stringify(value) : String(value))
    })

    const result = editDialog.entity ? await updateBranch(editDialog.entity.id, formData) : await createBranch(formData)

    if (result.success) {
      toast.success(editDialog.entity ? "Filial atualizada" : "Filial criada")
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

  const columns: ColumnDef<Branch>[] = useMemo(() => {
    const columns: ColumnDef<Branch>[] = [
      createSelectColumn<Branch>(),
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => {
          const status = row.original.status
          return <Badge variant={status ? "success" : "destructive"}>{status ? "Ativa" : "Inativa"}</Badge>
        },
      },
      { accessorKey: "name", header: "Nome", cell: ({ row }) => <ColorBadge label={row.original.name} color={row.original.color} /> },
      {
        id: "client",
        header: "Cliente",
        cell: ({ row }) => <ColorBadge label={row.original.client.name} color={row.original.client.color} />,
      },
      { accessorKey: "code", header: "Código", cell: ({ row }) => row.original.code || "-" },
      {
        id: "crms",
        header: "CRM Rubeus",
        cell: ({ row }) => {
          const active = row.original.crms.filter((c) => c.status)
          if (!active.length) return <span className="text-muted-foreground">Sem link</span>
          return (
            <div className="flex flex-wrap gap-1">
              {active.map((c) => (
                <Badge key={c.id} variant="outline" title={c.link}>
                  {c.name}
                </Badge>
              ))}
            </div>
          )
        },
      },
    ]

    const actionsColumn: ColumnDef<Branch> = {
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
            <Plus className="h-4 w-4 mr-2" /> Nova Filial
          </Button>
        }
      />
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{editDialog.entity ? "Editar Filial" : "Nova Filial"}</DialogTitle>
        </DialogHeader>
        <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <DialogBody>
            <Controller
 control={form.control}
 name="status"
 render={({ field }) => (
 <StatusSwitch id="status" checked={field.value ?? true} onCheckedChange={field.onChange} />
 )}
 />
            <Field>
              <FieldLabel htmlFor="clientId">Cliente</FieldLabel>
              <ClientSelect
                id="clientId"
                searchable
                clients={clients}
                value={form.watch("clientId")}
                onValueChange={(v) => form.setValue("clientId", v, { shouldValidate: true })}
                invalid={!!form.formState.errors.clientId}
                disabled={!!editDialog.entity}
              />
              <FieldError errors={[form.formState.errors.clientId]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="name">Nome</FieldLabel>
              <Input id="name" {...form.register("name")} placeholder="Nome da filial" aria-invalid={!!form.formState.errors.name} />
              <FieldError errors={[form.formState.errors.name]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="code">Código</FieldLabel>
              <Input id="code" {...form.register("code")} placeholder="Ex.: CODFILIAL (opcional)" />
              <FieldError errors={[form.formState.errors.code]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="color">Cor</FieldLabel>
              <Input id="color" type="color" className="h-10 p-1" style={{ width: "30%" }} {...form.register("color")} />
              <FieldError errors={[form.formState.errors.color]} />
            </Field>
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">CRMs Rubeus</p>
                <Button type="button" variant="outline" size="sm" onClick={() => crms.append({ name: "", link: "", status: true })}>
                  <Plus className="h-4 w-4 mr-2" /> Adicionar CRM
                </Button>
              </div>
              {crms.fields.length === 0 && <p className="text-sm text-muted-foreground">Nenhum link de CRM Rubeus parametrizado.</p>}
              {crms.fields.map((item, index) => {
                const errors = form.formState.errors.crms?.[index]
                return (
                  <div key={item.id} className="space-y-3 rounded-md border p-3">
                    <Field>
                      <FieldLabel htmlFor={`crm-name-${index}`}>Nome do CRM</FieldLabel>
                      <Input id={`crm-name-${index}`} {...form.register(`crms.${index}.name`)} placeholder="Ex.: Produção" aria-invalid={!!errors?.name} />
                      <FieldError errors={[errors?.name]} />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`crm-link-${index}`}>Link do CRM</FieldLabel>
                      <Input id={`crm-link-${index}`} {...form.register(`crms.${index}.link`)} placeholder="https://cliente.apprubeus.com.br" aria-invalid={!!errors?.link} />
                      <FieldError errors={[errors?.link]} />
                    </Field>
                    <div className="flex items-center justify-between gap-2">
                      <Controller
                        control={form.control}
                        name={`crms.${index}.status`}
                        render={({ field }) => <StatusSwitch id={`crm-status-${index}`} checked={field.value ?? true} onCheckedChange={field.onChange} />}
                      />
                      <Button type="button" variant="ghost" size="icon-sm" aria-label="Remover CRM" onClick={() => crms.remove(index)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                )
              })}
              <FieldError errors={[form.formState.errors.crms?.root ?? (form.formState.errors.crms as { message?: string } | undefined)]} />
            </div>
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
      onApply={() => pushParams({ status: statusFilter || undefined, clientId: clientFilter.length ? clientFilter.join(",") : undefined, page: 1 })}
      onClear={() => {
        setStatusFilter("")
        setClientFilter([])
        pushParams({ status: undefined, clientId: undefined, page: 1 })
      }}
    >
      <Field>
        <FieldLabel>Status</FieldLabel>
        <Select
          items={[
            { value: "all", label: "Todos" },
            { value: "true", label: "Ativa" },
            { value: "false", label: "Inativa" },
          ]}
          value={statusFilter || "all"}
          onValueChange={(v) => setStatusFilter(v === "all" || !v ? "" : v)}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Todos" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            <SelectItem value="true">Ativa</SelectItem>
            <SelectItem value="false">Inativa</SelectItem>
          </SelectContent>
        </Select>
      </Field>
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
    </DataTableFilterPanel>
  )

  return (
    <>
      <PageHeader title="Filiais" description="Gerenciar filiais dos clientes" />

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
        searchPlaceholder="Buscar por nome ou código..."
        onSearch={(v) => pushParams({ search: v || undefined, page: 1 })}
        toolbarActions={canCreate ? newDialog : undefined}
        filterPanel={filterPanel}
        sort={sort}
        onSortChange={onSortChange}
        sortableColumns={SORTABLE_COLUMNS}
        bulkDelete={
          !canDelete
            ? undefined
            : { getId: (row) => row.id, getRowLabel: (row) => row.name, action: bulkDeleteBranches, onSuccess: () => refresh() }
        }
      />

      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ open, id: deleteDialog.id })}
        title="Excluir Filial"
        description="Tem certeza que deseja excluir esta filial? Esta ação pode ser revertida posteriormente."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => deleteDialog.id && handleDelete(deleteDialog.id)}
      />
    </>
  )
}
