"use client"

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
import { TruncatedText } from "@/components/shared/truncated-text"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field, FieldLabel, FieldError } from "@/components/ui/field"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Plus, Loader2 } from "lucide-react"
import {
  deleteDataSourceCategory,
  restoreDataSourceCategory,
  createDataSourceCategory,
  updateDataSourceCategory,
  bulkDeleteDataSourceCategories,
  setDataSourceCategoryStatus,
} from "@/actions/admin/data-source-categories"
import {
  createDataSourceCategorySchema,
  updateDataSourceCategorySchema,
  type CreateDataSourceCategoryInput,
} from "@/schemas/data-source-category.schema"
import { toast } from "@/lib/toast"
import { useCrudTable } from "@/hooks/use-crud-table"
import { useHasPermission } from "@/hooks/use-permissions"
import type { DataSourceCategory } from "@/generated/prisma/client"
import type { PaginationMeta } from "@/types/common"

type CategoryRow = DataSourceCategory & { _count?: { dataSources: number } }

interface DataSourceCategoryTableProps {
  data: CategoryRow[]
  meta: PaginationMeta
}

const SORTABLE_COLUMNS = ["name", "description", "status"]

export function DataSourceCategoryTable({ data, meta }: DataSourceCategoryTableProps) {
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
  } = useCrudTable<CategoryRow>({
    deleteAction: deleteDataSourceCategory,
    restoreAction: restoreDataSourceCategory,
    setStatusAction: setDataSourceCategoryStatus,
    deleteSuccessMessage: "Categoria excluída com sucesso",
    restoreSuccessMessage: "Categoria restaurada com sucesso",
    defaultSort: { field: "name", direction: "asc" },
  })
  const canCreate = useHasPermission("data_source_categories", "create")
  const canUpdate = useHasPermission("data_source_categories", "update")
  const canDelete = useHasPermission("data_source_categories", "delete")
  const [loading, setLoading] = useState(false)
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "")

  const form = useForm<CreateDataSourceCategoryInput>({
    mode: "onChange",
    resolver: zodResolver(editDialog.entity ? updateDataSourceCategorySchema : createDataSourceCategorySchema) as Resolver<CreateDataSourceCategoryInput>,
    values: editDialog.entity
      ? { name: editDialog.entity.name, description: editDialog.entity.description ?? "", status: editDialog.entity.status }
      : { name: "", description: "", status: true },
  })

  async function onSubmit(values: CreateDataSourceCategoryInput) {
    setLoading(true)
    const formData = new FormData()
    Object.entries(values).forEach(([key, value]) => {
      if (value !== undefined) formData.append(key, String(value))
    })

    const result = editDialog.entity
      ? await updateDataSourceCategory(editDialog.entity.id, formData)
      : await createDataSourceCategory(formData)

    if (result.success) {
      toast.success(editDialog.entity ? "Categoria atualizada" : "Categoria criada")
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

  const columns: ColumnDef<CategoryRow>[] = useMemo(() => {
    const cols: ColumnDef<CategoryRow>[] = [
      createSelectColumn<CategoryRow>(),
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => {
          const status = row.getValue("status") as boolean
          return <Badge variant={status ? "success" : "destructive"}>{status ? "Ativo" : "Inativo"}</Badge>
        },
      },
      { accessorKey: "name", header: "Nome", cell: ({ row }) => <TruncatedText text={row.original.name} /> },
      {
        accessorKey: "description",
        header: "Descrição",
        cell: ({ row }) => (row.original.description ? <TruncatedText text={row.original.description} /> : "-"),
      },
      { id: "sources", header: "Fontes", cell: ({ row }) => row.original._count?.dataSources ?? 0 },
    ]
    if (canUpdate || canDelete) {
      cols.push({
        id: "actions",
        cell: ({ row }) => (
          <EntityActionsCell
            onEdit={canUpdate ? () => setEditDialog({ open: true, entity: row.original }) : undefined}
            onDelete={canDelete ? () => setDeleteDialog({ open: true, id: row.original.id }) : undefined}
            onToggleStatus={canUpdate ? () => handleToggleStatus(row.original.id, row.original.status) : undefined}
            isActive={row.original.status}
          />
        ),
      })
    }
    return cols
  }, [canUpdate, canDelete, setEditDialog, setDeleteDialog, handleToggleStatus])

  const newDialog = (
    <Dialog open={editDialog.open} onOpenChange={(open) => { setEditDialog({ open, entity: open ? editDialog.entity : undefined }); if (!open) form.reset() }}>
      <DialogTrigger render={<Button><Plus className="h-4 w-4 mr-2" /> Nova Categoria</Button>} />
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{editDialog.entity ? "Editar Categoria" : "Nova Categoria"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <DialogBody>
            <div className="flex items-center gap-2">
              <Controller
                control={form.control}
                name="status"
                render={({ field }) => (
                  <Checkbox id="status" checked={field.value ?? true} onCheckedChange={(value) => field.onChange(!!value)} />
                )}
              />
              <Label htmlFor="status">Categoria ativa</Label>
            </div>
            <Field>
              <FieldLabel htmlFor="name">Nome</FieldLabel>
              <Input id="name" maxLength={100} {...form.register("name")} placeholder="Ex.: TDN, Manual RM, API Rubeus" aria-invalid={!!form.formState.errors.name} />
              <FieldError errors={[form.formState.errors.name]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="description">Descrição</FieldLabel>
              <Input id="description" maxLength={500} {...form.register("description")} placeholder="Opcional" aria-invalid={!!form.formState.errors.description} />
              <FieldError errors={[form.formState.errors.description]} />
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
      onApply={() => pushParams({ status: statusFilter || undefined, page: 1 })}
      onClear={() => {
        setStatusFilter("")
        pushParams({ status: undefined, page: 1 })
      }}
    >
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
      <PageHeader title="Categorias de Fonte de dados" description="Agrupe as fontes de documentação consultadas pelo assistente de IA" />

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
        searchPlaceholder="Buscar por nome ou descrição..."
        onSearch={(v) => pushParams({ search: v || undefined, page: 1 })}
        toolbarActions={canCreate ? newDialog : undefined}
        filterPanel={filterPanel}
        sort={sort}
        onSortChange={onSortChange}
        sortableColumns={SORTABLE_COLUMNS}
        bulkDelete={!canDelete ? undefined : {
          getId: (row) => row.id,
          getRowLabel: (row) => row.name,
          action: bulkDeleteDataSourceCategories,
          onSuccess: () => refresh(),
        }}
      />

      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ open, id: deleteDialog.id })}
        title="Excluir Categoria"
        description="Tem certeza que deseja excluir esta categoria? Esta ação pode ser revertida posteriormente."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => deleteDialog.id && handleDelete(deleteDialog.id)}
      />
    </>
  )
}
