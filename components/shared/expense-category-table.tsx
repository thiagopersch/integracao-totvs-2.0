"use client"

import { useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { useForm, Controller, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2, Plus } from "lucide-react"
import { DataTable } from "@/components/shared/data-table"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { EntityActionsCell } from "@/components/shared/entity-actions-cell"
import { createSelectColumn } from "@/components/shared/select-column"
import { ColorBadge } from "@/components/shared/color-badge"
import { StatusSwitch } from "@/components/shared/status-switch"
import { TruncatedText } from "@/components/shared/truncated-text"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field, FieldLabel, FieldError } from "@/components/ui/field"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { bulkDeleteExpenseCategories, deleteExpenseCategory, saveExpenseCategory, setExpenseCategoryStatus } from "@/actions/expense-categories"
import { expenseCategorySchema, type ExpenseCategoryInput } from "@/schemas/expense-category.schema"
import { useCrudTable } from "@/hooks/use-crud-table"
import { useHasPermission } from "@/hooks/use-permissions"
import { toast } from "@/lib/toast"
import type { PaginationMeta } from "@/types/common"

export type ExpenseCategoryRow = { id: string; name: string; description: string | null; color: string; status: boolean; expenses: number }

const EMPTY: ExpenseCategoryInput = { name: "", description: "", color: "#6366f1", status: true }

export function ExpenseCategoryTable({ data, meta }: { data: ExpenseCategoryRow[]; meta: PaginationMeta }) {
  const { deleteDialog, setDeleteDialog, editDialog, setEditDialog, pushParams, handleDelete, handleToggleStatus, sort, onSortChange, refresh, isPending, optimisticRows } =
    useCrudTable<ExpenseCategoryRow>({
      deleteAction: deleteExpenseCategory,
      setStatusAction: setExpenseCategoryStatus,
      deleteSuccessMessage: "Categoria excluída com sucesso",
      defaultSort: { field: "name", direction: "asc" },
    })
  const canCreate = useHasPermission("expenses", "create")
  const canUpdate = useHasPermission("expenses", "update")
  const canDelete = useHasPermission("expenses", "delete")
  const [loading, setLoading] = useState(false)
  const entity = editDialog.entity
  const form = useForm<ExpenseCategoryInput>({
    mode: "onChange",
    resolver: zodResolver(expenseCategorySchema) as Resolver<ExpenseCategoryInput>,
    values: entity ? { name: entity.name, description: entity.description ?? "", color: entity.color, status: entity.status } : EMPTY,
  })

  function close() {
    form.reset()
    setEditDialog({ open: false })
  }

  async function onSubmit(values: ExpenseCategoryInput) {
    setLoading(true)
    const result = await saveExpenseCategory(entity?.id ?? null, values)
    setLoading(false)
    if (!result.success) return void toast.error(result.error)
    toast.success(entity ? "Categoria atualizada" : "Categoria criada")
    close()
    refresh()
  }

  const columns: ColumnDef<ExpenseCategoryRow>[] = useMemo(() => {
    const cols: ColumnDef<ExpenseCategoryRow>[] = [
      createSelectColumn<ExpenseCategoryRow>(),
      { accessorKey: "name", header: "Nome", cell: ({ row }) => <ColorBadge label={row.original.name} color={row.original.color} solid className="max-w-full" /> },
      { id: "description", header: "Descrição", cell: ({ row }) => <TruncatedText text={row.original.description || "—"} /> },
      { id: "expenses", header: "Despesas", cell: ({ row }) => <span className="tabular-nums">{row.original.expenses}</span> },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => <ColorBadge label={row.original.status ? "Ativado" : "Desativado"} color={row.original.status ? "#22c55e" : "#6b7280"} />,
      },
    ]
    if (canUpdate || canDelete) {
      cols.push({
        id: "actions",
        cell: ({ row }) => (
          <EntityActionsCell
            isActive={row.original.status}
            onToggleStatus={canUpdate ? () => handleToggleStatus(row.original.id, row.original.status) : undefined}
            onEdit={canUpdate ? () => setEditDialog({ open: true, entity: row.original }) : undefined}
            onDelete={canDelete ? () => setDeleteDialog({ open: true, id: row.original.id }) : undefined}
          />
        ),
      })
    }
    return cols
  }, [canUpdate, canDelete, handleToggleStatus, setEditDialog, setDeleteDialog])

  return (
    <>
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
        searchPlaceholder="Buscar categoria..."
        onSearch={(v) => pushParams({ search: v || undefined, page: 1 })}
        toolbarActions={
          canCreate ? (
            <Button onClick={() => setEditDialog({ open: true })}>
              <Plus className="h-4 w-4 mr-2" /> Nova Categoria
            </Button>
          ) : undefined
        }
        sort={sort}
        onSortChange={onSortChange}
        sortableColumns={["name", "status"]}
        bulkDelete={
          !canDelete ? undefined : { getId: (row) => row.id, getRowLabel: (row) => row.name, action: bulkDeleteExpenseCategories, onSuccess: () => refresh() }
        }
      />

      <Dialog open={editDialog.open} onOpenChange={(open) => !open && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{entity ? "Editar Categoria" : "Nova Categoria"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={form.handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <DialogBody>
              <Controller control={form.control} name="status" render={({ field }) => <StatusSwitch id="status" checked={field.value} onCheckedChange={field.onChange} />} />
              <Field>
                <FieldLabel htmlFor="name">Nome</FieldLabel>
                <Input id="name" maxLength={60} {...form.register("name")} aria-invalid={!!form.formState.errors.name} />
                <FieldError errors={[form.formState.errors.name]} />
              </Field>
              <Field>
                <FieldLabel htmlFor="description">Descrição</FieldLabel>
                <Input id="description" maxLength={200} {...form.register("description")} />
                <FieldError errors={[form.formState.errors.description]} />
              </Field>
              <Field>
                <FieldLabel htmlFor="color">Cor</FieldLabel>
                <Input id="color" type="color" className="h-10 w-32 p-1" {...form.register("color")} />
              </Field>
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close} disabled={loading}>Cancelar</Button>
              <Button type="submit" disabled={loading}>
                {loading && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                Salvar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ open, id: deleteDialog.id })}
        title="Excluir Categoria"
        description="Tem certeza que deseja excluir esta categoria? Categorias usadas em despesas não podem ser excluídas."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => deleteDialog.id && handleDelete(deleteDialog.id)}
      />
    </>
  )
}
