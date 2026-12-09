"use client"

import { useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { ExternalLink, Loader2, Plus } from "lucide-react"
import { DataTable } from "@/components/shared/data-table"
import { DataTableFilterPanel } from "@/components/shared/data-table-filter-panel"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { EntityActionsCell } from "@/components/shared/entity-actions-cell"
import { createSelectColumn } from "@/components/shared/select-column"
import { TruncatedText } from "@/components/shared/truncated-text"
import { MarkdownEditor } from "@/components/shared/markdown-editor"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  bulkDeleteLegalDocuments,
  deleteLegalDocument,
  restoreLegalDocument,
  saveLegalDocument,
  setLegalDocumentStatus,
} from "@/actions/admin/legal-documents"
import { useCrudTable } from "@/hooks/use-crud-table"
import { isPinnedSlug, publicLegalPath } from "@/lib/legal"
import { toast } from "@/lib/toast"
import { legalDocumentSchema, type LegalDocumentInput } from "@/schemas/legal-document.schema"
import type { LegalDocument } from "@/generated/prisma/client"
import type { PaginationMeta } from "@/types/common"

const SORTABLE_COLUMNS = ["title", "slug", "status", "updatedAt"]
const STATUS_ITEMS = [
  { value: "all", label: "Todos" },
  { value: "true", label: "Ativo" },
  { value: "false", label: "Inativo" },
]
const dateTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
})

export function LegalDocumentTable({ data, meta }: { data: LegalDocument[]; meta: PaginationMeta }) {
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
  } = useCrudTable<LegalDocument>({
    deleteAction: deleteLegalDocument,
    restoreAction: restoreLegalDocument,
    setStatusAction: setLegalDocumentStatus,
    deleteSuccessMessage: "Texto excluído com sucesso",
    restoreSuccessMessage: "Texto restaurado com sucesso",
    defaultSort: { field: "title", direction: "asc" },
  })
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "")
  const editing = editDialog.entity
  const pinned = !!editing && isPinnedSlug(editing.slug)

  const form = useForm<LegalDocumentInput>({
    resolver: zodResolver(legalDocumentSchema),
    values: editing
      ? { title: editing.title, slug: editing.slug, content: editing.content, status: editing.status }
      : { title: "", slug: "", content: "", status: true },
  })
  const { errors, isSubmitting } = form.formState

  function close() {
    form.reset()
    setEditDialog({ open: false })
  }

  async function onSubmit(input: LegalDocumentInput) {
    const result = await saveLegalDocument(input, editing?.id)
    if (!result.success) {
      toast.error(result.error)
      return
    }
    toast.success(editing ? "Texto atualizado" : "Texto criado")
    close()
    refresh()
  }

  const columns: ColumnDef<LegalDocument>[] = useMemo(
    () => [
      createSelectColumn<LegalDocument>(),
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => (
          <Badge variant={row.original.status ? "success" : "destructive"}>
            {row.original.status ? "Ativo" : "Inativo"}
          </Badge>
        ),
      },
      { accessorKey: "title", header: "Título", cell: ({ row }) => <TruncatedText text={row.original.title} /> },
      { accessorKey: "slug", header: "Endereço", cell: ({ row }) => publicLegalPath(row.original.slug) },
      {
        accessorKey: "updatedAt",
        header: "Atualizado em",
        cell: ({ row }) => dateTime.format(new Date(row.original.updatedAt)),
      },
      {
        id: "actions",
        cell: ({ row }) => {
          const fixed = isPinnedSlug(row.original.slug)
          return (
            <EntityActionsCell
              onEdit={() => setEditDialog({ open: true, entity: row.original })}
              onDelete={fixed ? undefined : () => setDeleteDialog({ open: true, id: row.original.id })}
              onToggleStatus={fixed ? undefined : () => handleToggleStatus(row.original.id, row.original.status)}
              isActive={row.original.status}
              extraItems={
                <DropdownMenuItem onClick={() => window.open(publicLegalPath(row.original.slug), "_blank", "noopener")}>
                  <ExternalLink className="mr-2 h-4 w-4" /> Abrir página
                </DropdownMenuItem>
              }
            />
          )
        },
      },
    ],
    [setEditDialog, setDeleteDialog, handleToggleStatus]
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
          items={STATUS_ITEMS}
          value={statusFilter || "all"}
          onValueChange={(v) => setStatusFilter(v === "all" || !v ? "" : v)}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Todos" />
          </SelectTrigger>
          <SelectContent>
            {STATUS_ITEMS.map((item) => (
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
        searchPlaceholder="Buscar por título ou endereço..."
        onSearch={(v) => pushParams({ search: v || undefined, page: 1 })}
        toolbarActions={
          <Button onClick={() => setEditDialog({ open: true })}>
            <Plus className="mr-2 h-4 w-4" /> Novo texto
          </Button>
        }
        filterPanel={filterPanel}
        sort={sort}
        onSortChange={onSortChange}
        sortableColumns={SORTABLE_COLUMNS}
        bulkDelete={{
          getId: (row) => row.id,
          getRowLabel: (row) => row.title,
          action: bulkDeleteLegalDocuments,
          onSuccess: () => refresh(),
        }}
      />

      <Dialog open={editDialog.open} onOpenChange={(open) => !open && !isSubmitting && close()}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Editar texto" : "Novo texto"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={form.handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <DialogBody>
              <div className="flex items-center gap-2">
                <Controller
                  control={form.control}
                  name="status"
                  render={({ field }) => (
                    <Checkbox
                      id="status"
                      disabled={pinned}
                      checked={field.value}
                      onCheckedChange={(v) => field.onChange(!!v)}
                    />
                  )}
                />
                <Label htmlFor="status">Texto ativo (visível na página pública)</Label>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="title">Título</FieldLabel>
                  <Input id="title" {...form.register("title")} aria-invalid={!!errors.title} />
                  <FieldError errors={[errors.title]} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="slug">Endereço</FieldLabel>
                  <Input
                    id="slug"
                    {...form.register("slug")}
                    readOnly={pinned}
                    placeholder="politica-de-cookies"
                    aria-invalid={!!errors.slug}
                  />
                  <FieldError errors={[errors.slug]} />
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor="content">Texto (Markdown)</FieldLabel>
                <Controller
                  control={form.control}
                  name="content"
                  render={({ field }) => (
                    <MarkdownEditor
                      id="content"
                      label="Texto"
                      height={380}
                      value={field.value}
                      onChange={field.onChange}
                      invalid={!!errors.content}
                    />
                  )}
                />
                <FieldError errors={[errors.content]} />
              </Field>
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close} disabled={isSubmitting}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Salvar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ open, id: deleteDialog.id })}
        title="Excluir texto"
        description="Tem certeza que deseja excluir este texto? A página pública dele deixa de existir."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => deleteDialog.id && handleDelete(deleteDialog.id)}
      />
    </>
  )
}
