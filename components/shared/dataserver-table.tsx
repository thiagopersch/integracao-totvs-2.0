"use client"

import { useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { useForm, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { DataTable } from "@/components/shared/data-table"
import { PageHeader } from "@/components/shared/page-header"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { EntityActionsCell } from "@/components/shared/entity-actions-cell"
import { createSelectColumn } from "@/components/shared/select-column"
import { TruncatedText } from "@/components/shared/truncated-text"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field, FieldLabel, FieldError } from "@/components/ui/field"
import { CodeValidationFields, useCodeValidation, type ValidationClient, type ValidationTbc } from "@/components/shared/code-validation"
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
  deleteDataserver,
  restoreDataserver,
  createDataserver,
  updateDataserver,
  validateDataserverCode,
  bulkDeleteDataservers,
} from "@/actions/admin/dataservers"
import { createDataserverSchema, updateDataserverSchema, type CreateDataserverInput } from "@/schemas/dataserver.schema"
import { toast } from "@/lib/toast"
import { useCrudTable } from "@/hooks/use-crud-table"
import { useHasPermission } from "@/hooks/use-permissions"
import type { Dataserver } from "@/generated/prisma/client"
import type { PaginationMeta } from "@/types/common"
import { WithTooltip } from "@/components/shared/with-tooltip"

interface DataserverTableProps {
  data: Dataserver[]
  meta: PaginationMeta
  clients: ValidationClient[]
  tbcs: ValidationTbc[]
}

const SORTABLE_COLUMNS = ["code", "name", "nameAlternative"]

export function DataserverTable({ data, meta, clients, tbcs }: DataserverTableProps) {
  const {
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
  } = useCrudTable<Dataserver>({
    deleteAction: deleteDataserver,
    restoreAction: restoreDataserver,
    deleteSuccessMessage: "Dataserver excluído com sucesso",
    restoreSuccessMessage: "Dataserver restaurado com sucesso",
    defaultSort: { field: "code", direction: "asc" },
  })
  const canCreate = useHasPermission("dataservers", "create")
  const canUpdate = useHasPermission("dataservers", "update")
  const canDelete = useHasPermission("dataservers", "delete")
  const [loading, setLoading] = useState(false)

  const form = useForm<CreateDataserverInput>({
    mode: "onChange",
    resolver: zodResolver(editDialog.entity ? updateDataserverSchema : createDataserverSchema) as Resolver<CreateDataserverInput>,
    values: editDialog.entity
      ? { code: editDialog.entity.code, nameAlternative: editDialog.entity.nameAlternative || "", name: editDialog.entity.name }
      : { code: "", nameAlternative: "", name: "" },
  })

  const validation = useCodeValidation(form.watch("code"), "dataserver", validateDataserverCode)
  const { isValidated } = validation

  async function onSubmit(data: CreateDataserverInput) {
    setLoading(true)
    const formData = new FormData()
    Object.entries(data).forEach(([key, value]) => {
      if (value !== undefined) formData.append(key, String(value))
    })

    const result = editDialog.entity
      ? await updateDataserver(editDialog.entity.id, formData)
      : await createDataserver(formData)

    if (result.success) {
      toast.success(editDialog.entity ? "Dataserver atualizado" : "Dataserver criado")
      form.reset()
      validation.reset()
      setEditDialog({ open: false })
      refresh()
    } else {
      toast.error(result.error || "Erro ao salvar")
    }
    setLoading(false)
  }

  function handleCancel() {
    form.reset()
    validation.reset()
    setEditDialog({ open: false })
  }

  const columns: ColumnDef<Dataserver>[] = useMemo(() => {
    const columns: ColumnDef<Dataserver>[] = [
    createSelectColumn<Dataserver>(),
    {
      accessorKey: "code",
      header: "Código",
    },
    {
      accessorKey: "name",
      header: "Nome",
      cell: ({ row }) => <TruncatedText text={row.original.name} />,
    },
    {
      accessorKey: "nameAlternative",
      header: "Nome Alternativo",
      cell: ({ row }) => row.getValue("nameAlternative") || "-",
    },
  ]

  const actionsColumn: ColumnDef<Dataserver> = {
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
    <Dialog
      open={editDialog.open}
      onOpenChange={(open) => {
        setEditDialog({ open, entity: open ? editDialog.entity : undefined })
        if (!open) { form.reset(); validation.reset() }
      }}
    >
      <DialogTrigger render={<Button><Plus className="h-4 w-4 mr-2" /> Novo Dataserver</Button>} />
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{editDialog.entity ? "Editar Dataserver" : "Novo Dataserver"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <DialogBody>
          <Field>
            <FieldLabel htmlFor="code">Código</FieldLabel>
            <Input
              id="code"
              {...form.register("code", { onChange: validation.invalidate })}
              placeholder="Código único (DataServerName no TOTVS)"
              aria-invalid={!!form.formState.errors.code}
            />
            <FieldError errors={[form.formState.errors.code]} />
          </Field>
          <CodeValidationFields clients={clients} tbcs={tbcs} validation={validation} />
          <Field>
            <FieldLabel htmlFor="name">Nome</FieldLabel>
            <Input id="name" {...form.register("name")} placeholder="Nome do dataserver" aria-invalid={!!form.formState.errors.name} />
            <FieldError errors={[form.formState.errors.name]} />
          </Field>
          <Field>
            <FieldLabel htmlFor="nameAlternative">Nome Alternativo</FieldLabel>
            <Input id="nameAlternative" {...form.register("nameAlternative")} placeholder="Nome alternativo (opcional)" />
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={handleCancel} disabled={loading}>Cancelar</Button>
          <WithTooltip label={!isValidated ? "Valide o dataserver antes de salvar" : undefined} disabledSafe>
            <Button type="submit" disabled={loading || !isValidated}>
              {loading && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Salvar
            </Button>
          </WithTooltip>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )

  return (
    <>
      <PageHeader title="Dataservers" description="Gerenciar dataservers" />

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
        searchPlaceholder="Buscar por código ou nome..."
        onSearch={(v) => pushParams({ search: v || undefined, page: 1 })}
        toolbarActions={canCreate ? newDialog : undefined}
        sort={sort}
        onSortChange={onSortChange}
        sortableColumns={SORTABLE_COLUMNS}
        bulkDelete={
          canDelete
            ? {
                getId: (row) => row.id,
                getRowLabel: (row) => row.code,
                action: bulkDeleteDataservers,
                onSuccess: () => refresh(),
              }
            : undefined
        }
      />

      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ open, id: deleteDialog.id })}
        title="Excluir Dataserver"
        description="Tem certeza que deseja excluir este dataserver? Esta ação pode ser revertida posteriormente."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => deleteDialog.id && handleDelete(deleteDialog.id)}
      />
    </>
  )
}
