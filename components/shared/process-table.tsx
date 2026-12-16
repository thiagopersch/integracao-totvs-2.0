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
import { WithTooltip } from "@/components/shared/with-tooltip"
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
import { deleteProcess, restoreProcess, createProcess, updateProcess, bulkDeleteProcesses, validateProcessCode } from "@/actions/admin/processes"
import { createProcessSchema, updateProcessSchema, type CreateProcessInput } from "@/schemas/process.schema"
import { toast } from "@/lib/toast"
import { useCrudTable } from "@/hooks/use-crud-table"
import { useHasPermission } from "@/hooks/use-permissions"
import type { Process } from "@/generated/prisma/client"
import type { PaginationMeta } from "@/types/common"

interface ProcessTableProps {
  data: Process[]
  meta: PaginationMeta
  clients: ValidationClient[]
  tbcs: ValidationTbc[]
}

const SORTABLE_COLUMNS = ["code", "name", "nameAlternative"]

export function ProcessTable({ data, meta, clients, tbcs }: ProcessTableProps) {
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
  } = useCrudTable<Process>({
    deleteAction: deleteProcess,
    restoreAction: restoreProcess,
    deleteSuccessMessage: "Processo excluído com sucesso",
    restoreSuccessMessage: "Processo restaurado com sucesso",
    defaultSort: { field: "code", direction: "asc" },
  })
  const canCreate = useHasPermission("processes", "create")
  const canUpdate = useHasPermission("processes", "update")
  const canDelete = useHasPermission("processes", "delete")
  const [loading, setLoading] = useState(false)

  const form = useForm<CreateProcessInput>({
    mode: "onChange",
    resolver: zodResolver(editDialog.entity ? updateProcessSchema : createProcessSchema) as Resolver<CreateProcessInput>,
    values: editDialog.entity
      ? { code: editDialog.entity.code, nameAlternative: editDialog.entity.nameAlternative || "", name: editDialog.entity.name }
      : { code: "", nameAlternative: "", name: "" },
  })

  const validation = useCodeValidation(form.watch("code"), "processo", validateProcessCode)
  const { isValidated } = validation

  async function onSubmit(data: CreateProcessInput) {
    setLoading(true)
    const formData = new FormData()
    Object.entries(data).forEach(([key, value]) => {
      if (value !== undefined) formData.append(key, String(value))
    })

    const result = editDialog.entity
      ? await updateProcess(editDialog.entity.id, formData)
      : await createProcess(formData)

    if (result.success) {
      toast.success(editDialog.entity ? "Processo atualizado" : "Processo criado")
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

  const columns: ColumnDef<Process>[] = useMemo(() => {
    const columns: ColumnDef<Process>[] = [
    createSelectColumn<Process>(),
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

  const actionsColumn: ColumnDef<Process> = {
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
    <Dialog open={editDialog.open} onOpenChange={(open) => { setEditDialog({ open, entity: open ? editDialog.entity : undefined }); if (!open) { form.reset(); validation.reset() } }}>
      <DialogTrigger render={<Button><Plus className="h-4 w-4 mr-2" /> Novo Processo</Button>} />
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{editDialog.entity ? "Editar Processo" : "Novo Processo"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <DialogBody>
          <Field>
            <FieldLabel htmlFor="code">Código</FieldLabel>
            <Input id="code" {...form.register("code", { onChange: validation.invalidate })} placeholder="Código único" aria-invalid={!!form.formState.errors.code} />
            <FieldError errors={[form.formState.errors.code]} />
          </Field>
          <CodeValidationFields clients={clients} tbcs={tbcs} validation={validation} />
          <Field>
            <FieldLabel htmlFor="name">Nome</FieldLabel>
            <Input id="name" {...form.register("name")} placeholder="Nome do processo" aria-invalid={!!form.formState.errors.name} />
            <FieldError errors={[form.formState.errors.name]} />
          </Field>
          <Field>
            <FieldLabel htmlFor="nameAlternative">Nome Alternativo</FieldLabel>
            <Input id="nameAlternative" {...form.register("nameAlternative")} placeholder="Nome alternativo (opcional)" />
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={handleCancel} disabled={loading}>Cancelar</Button>
          <WithTooltip label={!isValidated ? "Valide o processo antes de salvar" : undefined} disabledSafe>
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
      <PageHeader title="Processos" description="Gerenciar processos" />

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
        bulkDelete={!canDelete ? undefined : {
          getId: (row) => row.id,
          getRowLabel: (row) => row.code,
          action: bulkDeleteProcesses,
          onSuccess: () => refresh(),
        }}
      />

      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ open, id: deleteDialog.id })}
        title="Excluir Processo"
        description="Tem certeza que deseja excluir este processo? Esta ação pode ser revertida posteriormente."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => deleteDialog.id && handleDelete(deleteDialog.id)}
      />
    </>
  )
}
