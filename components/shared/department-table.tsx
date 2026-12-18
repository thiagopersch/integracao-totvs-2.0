"use client"

import { useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { useForm, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { DataTable } from "@/components/shared/data-table"
import { DataTableFilterPanel } from "@/components/shared/data-table-filter-panel"
import { PageHeader } from "@/components/shared/page-header"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { EntityActionsCell } from "@/components/shared/entity-actions-cell"
import { createSelectColumn } from "@/components/shared/select-column"
import { TruncatedText } from "@/components/shared/truncated-text"
import { ColorBadge } from "@/components/shared/color-badge"
import { BadgeList } from "@/components/shared/badge-list"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Field, FieldLabel, FieldError } from "@/components/ui/field"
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
import { deleteDepartment, createDepartment, updateDepartment, bulkDeleteDepartments } from "@/actions/departments"
import { createDepartmentSchema, updateDepartmentSchema, type CreateDepartmentInput } from "@/schemas/department.schema"
import { toast } from "@/lib/toast"
import { useCrudTable } from "@/hooks/use-crud-table"
import { useHasPermission } from "@/hooks/use-permissions"
import type { DepartmentWithLinks } from "@/services/department.service"
import type { RequesterOption } from "@/services/requester.service"
import type { ClientSelectOption } from "@/components/shared/client-select"
import { MultiSelect } from "@/components/ui/multi-select"
import { randomColor } from "@/lib/colors"
import { branchItems, pruneBranchIds, type BranchOption } from "@/lib/branches"
import type { PaginationMeta } from "@/types/common"

type Department = DepartmentWithLinks

interface DepartmentTableProps {
  data: Department[]
  meta: PaginationMeta
  clients: ClientSelectOption[]
  requesters: RequesterOption[]
  branches: BranchOption[]
}

const SORTABLE_COLUMNS = ["name", "description"]

export function DepartmentTable({ data, meta, clients, requesters, branches }: DepartmentTableProps) {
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
  } = useCrudTable<Department>({
    deleteAction: deleteDepartment,
    deleteSuccessMessage: "Setor excluído com sucesso",
    defaultSort: { field: "name", direction: "asc" },
  })
  const canCreate = useHasPermission("departments", "create")
  const canUpdate = useHasPermission("departments", "update")
  const canDelete = useHasPermission("departments", "delete")
  const [loading, setLoading] = useState(false)
  const [newColor, setNewColor] = useState(randomColor)
  const [clientFilter, setClientFilter] = useState<string[]>(() => (searchParams.get("clientId") || "").split(",").filter(Boolean))

  const [requesterFilter, setRequesterFilter] = useState<string[]>(() => (searchParams.get("requesterId") || "").split(",").filter(Boolean))
  const [branchFilter, setBranchFilter] = useState<string[]>(() => (searchParams.get("branchId") || "").split(",").filter(Boolean))
  const filterBranchItems = branchItems(branches, clients, clientFilter)

  const form = useForm<CreateDepartmentInput>({
    mode: "onChange",
    resolver: zodResolver(editDialog.entity ? updateDepartmentSchema : createDepartmentSchema) as Resolver<CreateDepartmentInput>,
    values: editDialog.entity
      ? {
          name: editDialog.entity.name,
          description: editDialog.entity.description || "",
          color: editDialog.entity.color,
          clientIds: editDialog.entity.departmentClients.map((dc) => dc.client.id),
          requesterIds: editDialog.entity.departmentRequesters.map((dr) => dr.requester.id),
          branchIds: editDialog.entity.departmentBranches.map((db) => db.branch.id),
        }
      : { name: "", description: "", color: newColor, clientIds: [], requesterIds: [], branchIds: [] },
  })
  const clientIds = form.watch("clientIds") || []
  const requesterIds = form.watch("requesterIds") || []
  const branchIds = form.watch("branchIds") || []
  // Only the branches of the picked clients; inactive ones stay listed while still marked.
  const branchOptions = clientIds.length ? branchItems(branches.filter((b) => b.status || branchIds.includes(b.id)), clients, clientIds) : []
  const selectedClients = new Set(clientIds)
  const clientRequesters = requesters.filter((r) => r.clientIds.some((id) => selectedClients.has(id)))
  const clientNames = new Map(clients.map((c) => [c.id, c.name]))
  // Listed under their client (the first picked one they belong to), both A→Z, so a long selection
  // reads as one block per client.
  const requesterItems = clientRequesters
    .map((r) => ({ value: r.id, label: r.name, color: r.color, group: clientNames.get(clientIds.find((id) => r.clientIds.includes(id)) ?? "") }))
    .sort((a, b) => (a.group ?? "").localeCompare(b.group ?? "") || a.label.localeCompare(b.label))

  function handleClientsChange(values: string[]) {
    const previousFirst = form.getValues("clientIds")?.[0]
    form.setValue("clientIds", values, { shouldValidate: true })
    form.setValue("branchIds", values.length ? pruneBranchIds(form.getValues("branchIds") || [], branches, values) : [])
    // Keep only requesters of at least one of the clients still picked.
    const selected = new Set(values)
    const allowed = new Set(requesters.filter((r) => r.clientIds.some((id) => selected.has(id))).map((r) => r.id))
    const current = form.getValues("requesterIds") || []
    form.setValue("requesterIds", current.filter((id) => allowed.has(id)), { shouldValidate: form.formState.isSubmitted })
    // Starts from the first client's color (only when that one changes, so adding more clients keeps it);
    // the color field stays editable.
    const first = clients.find((c) => c.id === values[0])
    if (first && first.id !== previousFirst) form.setValue("color", first.color, { shouldDirty: true })
  }

  async function onSubmit(data: CreateDepartmentInput) {
    setLoading(true)
    const formData = new FormData()
    Object.entries(data).forEach(([key, value]) => {
      if (Array.isArray(value)) value.forEach((v) => formData.append(key, v))
      else if (value !== undefined) formData.append(key, String(value))
    })
    // Sent even when empty: an absent field means "keep the saved branches" to the server.
    if (!data.branchIds?.length) formData.append("branchIds", "")

    const result = editDialog.entity
      ? await updateDepartment(editDialog.entity.id, formData)
      : await createDepartment(formData)

    if (result.success) {
      toast.success(editDialog.entity ? "Setor atualizado" : "Setor criado")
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

  const columns: ColumnDef<Department>[] = useMemo(() => {
    const columns: ColumnDef<Department>[] = [
    createSelectColumn<Department>(),
    { accessorKey: "name", header: "Nome", cell: ({ row }) => <ColorBadge label={row.original.name} color={row.original.color} /> },
    {
      id: "client",
      header: "Clientes",
      cell: ({ row }) => <BadgeList items={row.original.departmentClients.map(({ client }) => client)} max={3} />,
    },
    {
      id: "branches",
      header: "Filiais",
      cell: ({ row }) => {
        const links = row.original.departmentBranches
        return links.length ? <BadgeList items={links.map(({ branch }) => branch)} max={3} /> : <span className="text-muted-foreground">Todas</span>
      },
    },
    {
      id: "requesters",
      header: "Solicitantes",
      cell: ({ row }) => <BadgeList items={row.original.departmentRequesters.map(({ requester }) => requester)} max={3} />,
    },
    {
      accessorKey: "description",
      header: "Descrição",
      cell: ({ row }) => <TruncatedText text={(row.getValue("description") as string) || "-"} />,
    },
  ]

  const actionsColumn: ColumnDef<Department> = {
    id: "actions",
    cell: ({ row }) => (
      <EntityActionsCell
        onEdit={canUpdate ? () => setEditDialog({ open: true, entity: row.original }) : undefined}
        onDelete={canDelete ? () => setDeleteDialog({ open: true, id: row.original.id }) : undefined}
      />
    ),
  }
    if (canUpdate || canDelete) columns.push(actionsColumn)
    return columns
  }, [canUpdate, canDelete, setEditDialog, setDeleteDialog])

  const newDialog = (
    <Dialog open={editDialog.open} onOpenChange={(open) => { setEditDialog({ open, entity: open ? editDialog.entity : undefined }); if (open && !editDialog.entity) setNewColor(randomColor()); if (!open) form.reset() }}>
      <DialogTrigger render={<Button><Plus className="h-4 w-4 mr-2" /> Novo Setor</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editDialog.entity ? "Editar Setor" : "Novo Setor"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <DialogBody>
          <Field>
            <FieldLabel htmlFor="name">Nome</FieldLabel>
            <Input id="name" {...form.register("name")} placeholder="Nome do setor" aria-invalid={!!form.formState.errors.name} />
            <FieldError errors={[form.formState.errors.name]} />
          </Field>
          <Field>
            <FieldLabel htmlFor="clientIds">Clientes{clientIds.length > 0 && <span className="text-muted-foreground font-normal">({clientIds.length})</span>}</FieldLabel>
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
          <Field>
            <FieldLabel htmlFor="requesterIds">Solicitantes{requesterIds.length > 0 && <span className="text-muted-foreground font-normal">({requesterIds.length})</span>}</FieldLabel>
            <MultiSelect
              items={requesterItems}
              maxVisible={8}
              value={requesterIds}
              onValueChange={(v) => form.setValue("requesterIds", v, { shouldValidate: true })}
              placeholder={clientIds.length ? "Selecione os solicitantes" : "Selecione um cliente primeiro"}
              searchPlaceholder="Buscar solicitante..."
              emptyText="Nenhum solicitante destes clientes."
              disabled={!clientIds.length}
              className={form.formState.errors.requesterIds ? "border-destructive" : undefined}
            />
            <FieldError errors={[form.formState.errors.requesterIds]} />
          </Field>
          <Field>
            <FieldLabel htmlFor="description">Descrição</FieldLabel>
            <Textarea id="description" {...form.register("description")} placeholder="Descrição (opcional)" />
          </Field>
          <Field>
            <FieldLabel htmlFor="color">Cor</FieldLabel>
            <Input id="color" type="color" className="h-10 p-1" style={{ width: "30%" }} {...form.register("color")} />
            <FieldError errors={[form.formState.errors.color]} />
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={handleCancel} disabled={loading}>Cancelar</Button>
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
          clientId: clientFilter.length ? clientFilter.join(",") : undefined,
          branchId: pruneBranchIds(branchFilter, branches, clientFilter).join(",") || undefined,
          requesterId: requesterFilter.length ? requesterFilter.join(",") : undefined,
          page: 1,
        })
      }
      onClear={() => {
        setClientFilter([])
        setBranchFilter([])
        setRequesterFilter([])
        pushParams({ clientId: undefined, branchId: undefined, requesterId: undefined, page: 1 })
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
      {filterBranchItems.length > 0 && (
        <Field>
          <FieldLabel>Filiais</FieldLabel>
          <MultiSelect items={filterBranchItems} value={branchFilter} onValueChange={setBranchFilter} placeholder="Todas" searchPlaceholder="Buscar filial..." />
        </Field>
      )}
      <Field>
        <FieldLabel>Solicitantes</FieldLabel>
        <MultiSelect
          items={requesters
            .filter((r) => !clientFilter.length || r.clientIds.some((id) => clientFilter.includes(id)))
            .map((r) => ({ value: r.id, label: r.name, color: r.color }))}
          value={requesterFilter}
          onValueChange={setRequesterFilter}
          placeholder="Todos"
          searchPlaceholder="Buscar solicitante..."
        />
      </Field>
    </DataTableFilterPanel>
  )

  return (
    <>
      <PageHeader title="Setores" description="Gerenciar setores" />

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
        onSearch={(v) => pushParams({ search: v || undefined, page: 1 })}
        toolbarActions={canCreate ? newDialog : undefined}
        filterPanel={filterPanel}
        sort={sort}
        onSortChange={onSortChange}
        sortableColumns={SORTABLE_COLUMNS}
        bulkDelete={!canDelete ? undefined : {
          getId: (row) => row.id,
          getRowLabel: (row) => row.name,
          action: bulkDeleteDepartments,
          onSuccess: () => refresh(),
        }}
      />

      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ open, id: deleteDialog.id })}
        title="Excluir Setor"
        description="Tem certeza que deseja excluir este setor? Esta ação pode ser revertida posteriormente."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => deleteDialog.id && handleDelete(deleteDialog.id)}
      />
    </>
  )
}
