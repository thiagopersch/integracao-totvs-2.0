"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useCallback, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { useForm, useWatch, Controller, type Resolver } from "react-hook-form"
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
import { Skeleton } from "@/components/ui/skeleton"
import { Field, FieldLabel, FieldError } from "@/components/ui/field"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Plus, Loader2, RefreshCw, FileText } from "lucide-react"
import { documentPath } from "@/lib/data-sources/document"
import {
  deleteDataSource,
  restoreDataSource,
  createDataSource,
  updateDataSource,
  bulkDeleteDataSources,
  setDataSourceStatus,
} from "@/actions/admin/data-sources"
import { createDataSourceSchema, updateDataSourceSchema, type CreateDataSourceInput } from "@/schemas/data-source.schema"
import { toast } from "@/lib/toast"
import { useCrudTable } from "@/hooks/use-crud-table"
import { useHasPermission } from "@/hooks/use-permissions"
import type { DataSource } from "@/generated/prisma/client"
import type { PaginationMeta } from "@/types/common"

type DataSourceRow = DataSource & { category?: { id: string; name: string } | null }
type CategoryOption = { id: string; name: string }

interface DataSourceTableProps {
  data: DataSourceRow[]
  meta: PaginationMeta
  categories: CategoryOption[]
}

const SORTABLE_COLUMNS = ["categoryName", "title", "link", "syncStatus", "status"]

const SYNC_LABELS: Record<string, { label: string; variant: "success" | "destructive" | "secondary" }> = {
  OK: { label: "Sincronizada", variant: "success" },
  WEB: { label: "Consulta pela web", variant: "success" },
  ERROR: { label: "Erro", variant: "destructive" },
  PENDING: { label: "Pendente", variant: "secondary" },
}

function formatDate(value: Date | string | null) {
  return value ? new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : ""
}

export function DataSourceTable({ data, meta, categories }: DataSourceTableProps) {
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
  } = useCrudTable<DataSourceRow>({
    deleteAction: deleteDataSource,
    restoreAction: restoreDataSource,
    setStatusAction: setDataSourceStatus,
    deleteSuccessMessage: "Fonte de dados excluída com sucesso",
    restoreSuccessMessage: "Fonte de dados restaurada com sucesso",
    defaultSort: { field: "title", direction: "asc" },
  })
  const canCreate = useHasPermission("data_sources", "create")
  const canUpdate = useHasPermission("data_sources", "update")
  const canDelete = useHasPermission("data_sources", "delete")
  const [loading, setLoading] = useState(false)
  const router = useRouter()
  const [syncing, setSyncing] = useState<Set<string>>(new Set())
  const [categoryFilter, setCategoryFilter] = useState(searchParams.get("categoryId") || "")
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "")
  const [syncFilter, setSyncFilter] = useState(searchParams.get("syncStatus") || "")

  const form = useForm<CreateDataSourceInput>({
    mode: "onChange",
    resolver: zodResolver(editDialog.entity ? updateDataSourceSchema : createDataSourceSchema) as Resolver<CreateDataSourceInput>,
    values: editDialog.entity
      ? {
          origin: editDialog.entity.origin === "DOCUMENT" ? "DOCUMENT" : "LINK",
          categoryId: editDialog.entity.categoryId,
          title: editDialog.entity.title,
          link: editDialog.entity.link,
          includeChildren: editDialog.entity.includeChildren,
          status: editDialog.entity.status,
        }
      : { origin: "LINK", categoryId: "", title: "", link: "", includeChildren: true, status: true },
  })

  const selectedCategoryId = useWatch({ control: form.control, name: "categoryId" })
  const isDocument = useWatch({ control: form.control, name: "origin" }) === "DOCUMENT"

  // Re-downloads the documentation. Only the affected row shows a loading state.
  const syncSource = useCallback(
    async (id: string) => {
      setSyncing((prev) => new Set(prev).add(id))
      try {
        const response = await fetch(`/api/data-sources/${id}/sync`, { method: "POST" })
        const result = (await response.json().catch(() => null)) as { success?: boolean; web?: boolean; pageCount?: number; warnings?: string[]; error?: string } | null
        if (result?.success && result.web) {
          toast.success("O site não permite download: o assistente vai consultá-lo pela web")
        } else if (result?.success) {
          const extra = result.warnings?.length ? ` (${result.warnings.length} página(s) filha(s) com falha)` : ""
          toast.success(`Documentação sincronizada: ${result.pageCount} página(s)${extra}`)
        } else {
          toast.error(result?.error || "Erro ao sincronizar a documentação")
        }
      } catch {
        toast.error("Erro ao sincronizar a documentação")
      } finally {
        setSyncing((prev) => {
          const next = new Set(prev)
          next.delete(id)
          return next
        })
        refresh()
      }
    },
    [refresh]
  )

  async function onSubmit(values: CreateDataSourceInput) {
    const formData = new FormData()
    Object.entries(values).forEach(([key, value]) => {
      if (value !== undefined) formData.append(key, String(value))
    })
    setLoading(true)
    try {
      const result = editDialog.entity
        ? await updateDataSource(editDialog.entity.id, formData)
        : await createDataSource(formData)

      if (result.success) {
        toast.success(editDialog.entity ? "Fonte de dados atualizada" : "Fonte de dados criada")
        form.reset()
        setEditDialog({ open: false })
        refresh()
        // A new or changed link leaves the snapshot stale (server marks it PENDING): download it now.
        const saved = result.data as DataSource | undefined
        if (saved && saved.origin === "LINK" && saved.syncStatus === "PENDING") void syncSource(saved.id)
        // A new document is empty: go straight to writing it.
        else if (saved && saved.origin === "DOCUMENT" && !editDialog.entity) router.push(documentPath(saved.id))
      } else {
        toast.error(result.error || "Erro ao salvar")
      }
    } catch {
      toast.error("Erro ao salvar")
    } finally {
      setLoading(false)
    }
  }

  function handleCancel() {
    form.reset()
    setEditDialog({ open: false })
  }

  const columns: ColumnDef<DataSourceRow>[] = useMemo(() => {
    const cols: ColumnDef<DataSourceRow>[] = [
      createSelectColumn<DataSourceRow>(),
      {
        accessorKey: "status",
        header: "Status",
        meta: { width: 110 },
        cell: ({ row }) => {
          const status = row.getValue("status") as boolean
          return <Badge variant={status ? "success" : "destructive"}>{status ? "Ativo" : "Inativo"}</Badge>
        },
      },
      { id: "categoryName", header: "Categoria", meta: { flex: 0.8, minWidth: 140 }, cell: ({ row }) => row.original.category?.name || "-" },
      { accessorKey: "title", header: "Título", meta: { flex: 1.4, minWidth: 220 }, cell: ({ row }) => <TruncatedText text={row.original.title} className="max-w-full" /> },
      {
        accessorKey: "link",
        header: "Link",
        meta: { flex: 2, minWidth: 280 },
        cell: ({ row }) => row.original.origin === "DOCUMENT" ? (
          <Link href={row.original.link} className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline">
            <FileText className="h-4 w-4" /> Abrir documento
          </Link>
        ) : (
          <a
            href={row.original.link}
            target="_blank"
            rel="noopener noreferrer"
            className="block w-full min-w-0 max-w-[480px] truncate text-primary underline-offset-2 hover:underline"
            title={row.original.link}
          >
            {row.original.link}
          </a>
        ),
      },
      {
        accessorKey: "syncStatus",
        header: "Sincronização",
        meta: { flex: 1.4, minWidth: 250 },
        cell: ({ row }) => {
          const source = row.original
          if (syncing.has(source.id)) return <Skeleton className="h-8 w-40" />
          // Content provided by hand before the app only took links; "Sincronizar agora" replaces it.
          if (source.origin === "DOCUMENT") {
            const state = source.syncStatus === "OK"
              ? { label: "Documento", variant: "success" as const, hint: `Atualizado em ${formatDate(source.syncedAt)}` }
              : source.syncStatus === "ERROR"
                ? { label: "Erro", variant: "destructive" as const, hint: source.syncError ?? "" }
                : { label: "Pendente", variant: "secondary" as const, hint: source.syncedAt ? "Documento vazio ou imagens sem transcrição" : "Documento ainda não escrito" }
            return (
              <div className="flex w-full min-w-0 flex-col gap-0.5">
                <Badge variant={state.variant} className="w-fit">{state.label}</Badge>
                <span className="max-w-[480px] truncate text-xs text-muted-foreground" title={state.hint}>{state.hint}</span>
              </div>
            )
          }
          const info =
            source.origin === "MANUAL" && source.syncStatus === "OK"
              ? { label: "Conteúdo manual", variant: "success" as const }
              : (SYNC_LABELS[source.syncStatus] ?? SYNC_LABELS.PENDING)
          return (
            <div className="flex w-full min-w-0 flex-col gap-0.5">
              <Badge variant={info.variant} className="w-fit">{info.label}</Badge>
              {source.syncStatus === "OK" && (
                <span className="text-xs text-muted-foreground">
                  {source.pageCount} página(s) · {formatDate(source.syncedAt)}
                </span>
              )}
              {source.syncStatus === "WEB" && (
                <span className="text-xs text-muted-foreground">Buscado no site na hora da pergunta</span>
              )}
              {source.syncStatus === "ERROR" && source.syncError && (
                <span className="max-w-[480px] truncate text-xs text-destructive" title={source.syncError}>{source.syncError}</span>
              )}
            </div>
          )
        },
      },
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
            extraItems={
              canUpdate ? (
                <DropdownMenuItem onClick={() => void syncSource(row.original.id)} disabled={syncing.has(row.original.id)}>
                  <RefreshCw className="h-4 w-4 mr-2" /> {row.original.origin === "DOCUMENT" ? "Transcrever imagens" : "Sincronizar agora"}
                </DropdownMenuItem>
              ) : undefined
            }
          />
        ),
      })
    }
    return cols
  }, [canUpdate, canDelete, syncing, syncSource, setEditDialog, setDeleteDialog, handleToggleStatus])

  const newDialog = (
    <Dialog open={editDialog.open} onOpenChange={(open) => { setEditDialog({ open, entity: open ? editDialog.entity : undefined }); if (!open) form.reset() }}>
      <DialogTrigger render={<Button><Plus className="h-4 w-4 mr-2" /> Nova Fonte</Button>} />
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>{editDialog.entity ? "Editar Fonte de dados" : "Nova Fonte de dados"}</DialogTitle>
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
              <Label htmlFor="status">Disponível para o assistente de IA</Label>
            </div>
            {!editDialog.entity && (
              <Field>
                <FieldLabel htmlFor="origin">Tipo</FieldLabel>
                <Select
                  items={[{ value: "LINK", label: "Link de um site" }, { value: "DOCUMENT", label: "Documento escrito aqui" }]}
                  value={isDocument ? "DOCUMENT" : "LINK"}
                  onValueChange={(v) => form.setValue("origin", v === "DOCUMENT" ? "DOCUMENT" : "LINK", { shouldValidate: true })}
                >
                  <SelectTrigger id="origin" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="LINK">Link de um site</SelectItem>
                    <SelectItem value="DOCUMENT">Documento escrito aqui</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            )}
            <Field>
              <FieldLabel htmlFor="categoryId">Categoria</FieldLabel>
              <Select
                items={categories.map((c) => ({ value: c.id, label: c.name }))}
                value={selectedCategoryId || null}
                onValueChange={(v) => form.setValue("categoryId", v || "", { shouldValidate: true })}
              >
                <SelectTrigger className="w-full" aria-invalid={!!form.formState.errors.categoryId}>
                  <SelectValue placeholder="Selecione uma categoria" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError errors={[form.formState.errors.categoryId]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="title">Título</FieldLabel>
              <Input id="title" maxLength={255} {...form.register("title")} placeholder="Ex.: Framework TOTVS - Consulta SQL" aria-invalid={!!form.formState.errors.title} />
              <FieldError errors={[form.formState.errors.title]} />
            </Field>
            {isDocument ? (
              <p className="text-sm text-muted-foreground">
                Escreva como em um editor de texto, com imagens e tabelas, ou importe um arquivo Word.
              </p>
            ) : (
            <>
            <Field>
              <FieldLabel htmlFor="link">Link</FieldLabel>
              <Input id="link" maxLength={2000} {...form.register("link")} placeholder="https://tdn.totvs.com/..." aria-invalid={!!form.formState.errors.link} />
              <FieldError errors={[form.formState.errors.link]} />
            </Field>
            <div className="flex items-center gap-2">
              <Controller
                control={form.control}
                name="includeChildren"
                render={({ field }) => (
                  <Checkbox id="includeChildren" checked={field.value ?? true} onCheckedChange={(value) => field.onChange(!!value)} />
                )}
              />
              <Label htmlFor="includeChildren">Incluir páginas filhas (mesmo domínio e caminho, até 20 páginas)</Label>
            </div>
            <p className="text-sm text-muted-foreground">
              Basta o link. Se o site não permitir download, o assistente o consulta pela busca web do provedor de IA.
            </p>
            </>
            )}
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
      onApply={() => pushParams({ categoryId: categoryFilter || undefined, status: statusFilter || undefined, syncStatus: syncFilter || undefined, page: 1 })}
      onClear={() => {
        setCategoryFilter("")
        setStatusFilter("")
        setSyncFilter("")
        pushParams({ categoryId: undefined, status: undefined, syncStatus: undefined, page: 1 })
      }}
    >
      <Field>
        <FieldLabel>Categoria</FieldLabel>
        <Select
          items={[{ value: "all", label: "Todas" }, ...categories.map((c) => ({ value: c.id, label: c.name }))]}
          value={categoryFilter || "all"}
          onValueChange={(v) => setCategoryFilter(v === "all" || !v ? "" : v)}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Todas" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
            ))}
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
      <Field>
        <FieldLabel>Sincronização</FieldLabel>
        <Select
          items={[
            { value: "all", label: "Todas" },
            { value: "OK", label: "Sincronizada" },
            { value: "WEB", label: "Consulta pela web" },
            { value: "PENDING", label: "Pendente" },
            { value: "ERROR", label: "Erro" },
          ]}
          value={syncFilter || "all"}
          onValueChange={(v) => setSyncFilter(v === "all" || !v ? "" : v)}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Todas" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas</SelectItem>
            <SelectItem value="OK">Sincronizada</SelectItem>
            <SelectItem value="WEB">Consulta pela web</SelectItem>
            <SelectItem value="PENDING">Pendente</SelectItem>
            <SelectItem value="ERROR">Erro</SelectItem>
          </SelectContent>
        </Select>
      </Field>
    </DataTableFilterPanel>
  )

  return (
    <>
      <PageHeader title="Fontes de dados" description="Links de documentação (TDN, manuais, APIs) e documentos escritos aqui, que o assistente de IA consulta ao gerar cadastros e documentação" />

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
        searchPlaceholder="Buscar por título ou link..."
        onSearch={(v) => pushParams({ search: v || undefined, page: 1 })}
        toolbarActions={canCreate ? newDialog : undefined}
        filterPanel={filterPanel}
        sort={sort}
        onSortChange={onSortChange}
        sortableColumns={SORTABLE_COLUMNS}
        bulkDelete={!canDelete ? undefined : {
          getId: (row) => row.id,
          getRowLabel: (row) => row.title,
          action: bulkDeleteDataSources,
          onSuccess: () => refresh(),
        }}
      />

      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ open, id: deleteDialog.id })}
        title="Excluir Fonte de dados"
        description="Tem certeza que deseja excluir esta fonte? O assistente deixa de consultá-la. Esta ação pode ser revertida posteriormente."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => deleteDialog.id && handleDelete(deleteDialog.id)}
      />
    </>
  )
}
