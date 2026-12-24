"use client"

import { useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { useForm, useWatch, Controller, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { FileSpreadsheet, FileText, FileUp, Loader2, Network, Plus } from "lucide-react"
import {
  bulkDeleteTableLinks,
  createTableLink,
  deleteTableLink,
  searchTableLinkTables,
  updateTableLink,
} from "@/actions/totvs-table-links"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { DataTable } from "@/components/shared/data-table"
import { DataTableFilterPanel } from "@/components/shared/data-table-filter-panel"
import { EntityActionsCell } from "@/components/shared/entity-actions-cell"
import { PageHeader } from "@/components/shared/page-header"
import { createSelectColumn } from "@/components/shared/select-column"
import { TableLinksDiagramDialog } from "@/components/shared/table-links-diagram"
import { TotvsDictionaryTableSelect } from "@/components/shared/totvs-dictionary-table-select"
import { TotvsTableLinksImportDialog } from "@/components/shared/totvs-table-links-import-dialog"
import { TruncatedText } from "@/components/shared/truncated-text"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useCrudTable } from "@/hooks/use-crud-table"
import { useHasPermission } from "@/hooks/use-permissions"
import {
  buildJoinOn,
  normalizeFieldList,
  tableLinkFieldsProblem,
  tableLinkKey,
  type TableLinkRow,
} from "@/lib/totvs-table-links"
import { toast } from "@/lib/toast"
import { tableLinkEntrySchema, type TableLinkEntryInput } from "@/schemas/totvs-table-links.schema"
import type { PaginationMeta } from "@/types/common"

type Row = TableLinkRow & { id: string }

interface TotvsTableLinksTableProps {
  data: TableLinkRow[]
  meta: PaginationMeta
  filters: { search?: string; masterTable?: string; childTable?: string }
}

const SORTABLE_COLUMNS = ["masterTable", "childTable", "masterField", "childField"]
const EMPTY: TableLinkEntryInput = { masterTable: "", childTable: "", masterField: "", childField: "" }

export function TotvsTableLinksTable({ data, meta, filters }: TotvsTableLinksTableProps) {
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
  } = useCrudTable<Row>({
    deleteAction: deleteTableLink,
    deleteSuccessMessage: "Relacionamento excluído",
    defaultSort: { field: "masterTable", direction: "asc" },
  })
  const canCreate = useHasPermission("totvs_table_links", "create")
  const canUpdate = useHasPermission("totvs_table_links", "update")
  const canDelete = useHasPermission("totvs_table_links", "delete")
  const [saving, setSaving] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [diagramOpen, setDiagramOpen] = useState(false)
  const [masterFilter, setMasterFilter] = useState(filters.masterTable ?? "")
  const [childFilter, setChildFilter] = useState(filters.childTable ?? "")

  const rows: Row[] = useMemo(() => data.map((r) => ({ ...r, id: tableLinkKey(r) })), [data])
  const editing = editDialog.entity

  const form = useForm<TableLinkEntryInput>({
    mode: "onChange",
    resolver: zodResolver(tableLinkEntrySchema) as Resolver<TableLinkEntryInput>,
    values: editing
      ? {
          masterTable: editing.masterTable,
          childTable: editing.childTable,
          masterField: editing.masterField,
          childField: editing.childField,
        }
      : { ...EMPTY, masterTable: masterFilter, childTable: childFilter },
  })

  const [masterTable, childTable, masterField, childField] = useWatch({
    control: form.control,
    name: ["masterTable", "childTable", "masterField", "childField"],
  })
  // Live `ON` of the join this link produces — the same helper the SQL builders use.
  const joinPreview = useMemo(() => {
    const link = {
      masterTable: masterTable?.trim().toUpperCase() ?? "",
      childTable: childTable?.trim().toUpperCase() ?? "",
      masterField: normalizeFieldList(masterField),
      childField: normalizeFieldList(childField),
    }
    if (!link.masterTable || !link.childTable || !link.masterField || !link.childField) return null
    if (tableLinkFieldsProblem(link)) return null
    return `${link.masterTable} M\n${link.childTable} C ON ${buildJoinOn(link, "M", "C")}`
  }, [masterTable, childTable, masterField, childField])

  async function onSubmit(values: TableLinkEntryInput) {
    setSaving(true)
    const fd = new FormData()
    fd.append("masterTable", values.masterTable)
    fd.append("childTable", values.childTable)
    fd.append("masterField", values.masterField)
    fd.append("childField", values.childField)
    const result = editing ? await updateTableLink(editing.id, fd) : await createTableLink(fd)
    setSaving(false)
    if (result.success) {
      toast.success(editing ? "Relacionamento atualizado" : "Relacionamento criado")
      form.reset()
      setEditDialog({ open: false })
      refresh()
    } else toast.error(result.error || "Erro ao salvar")
  }

  function download(format: "csv" | "xlsx") {
    const qs = new URLSearchParams({ format })
    if (filters.search) qs.set("search", filters.search)
    if (filters.masterTable) qs.set("masterTable", filters.masterTable)
    if (filters.childTable) qs.set("childTable", filters.childTable)
    const a = document.createElement("a")
    a.href = `/api/totvs-table-links/export?${qs}`
    a.click()
    toast.success("Exportação iniciada — o arquivo será baixado em instantes")
  }

  const columns: ColumnDef<Row>[] = useMemo(() => {
    const mono = (v: string) => <TruncatedText text={v} className="max-w-[320px] font-mono text-sm" />
    const cols: ColumnDef<Row>[] = [
      ...(canDelete ? [createSelectColumn<Row>()] : []),
      {
        accessorKey: "masterTable",
        header: "Tabela mestre",
        size: 180,
        cell: ({ row }) => <span className="font-mono text-sm">{row.original.masterTable}</span>,
      },
      {
        accessorKey: "childTable",
        header: "Tabela filha",
        size: 180,
        cell: ({ row }) => <span className="font-mono text-sm">{row.original.childTable}</span>,
      },
      {
        accessorKey: "masterField",
        header: "Campo mestre",
        minSize: 220,
        cell: ({ row }) => mono(row.original.masterField),
      },
      {
        accessorKey: "childField",
        header: "Campo filho",
        minSize: 220,
        cell: ({ row }) => mono(row.original.childField),
      },
    ]
    if (canUpdate || canDelete) {
      cols.push({
        id: "actions",
        cell: ({ row }) => (
          <EntityActionsCell
            onEdit={canUpdate ? () => setEditDialog({ open: true, entity: row.original }) : undefined}
            onDelete={canDelete ? () => setDeleteDialog({ open: true, id: row.original.id }) : undefined}
          />
        ),
      })
    }
    return cols
  }, [canUpdate, canDelete, setEditDialog, setDeleteDialog])

  const filterPanel = (
    <DataTableFilterPanel
      onApply={() =>
        pushParams({ masterTable: masterFilter || undefined, childTable: childFilter || undefined, page: 1 })
      }
      onClear={() => {
        setMasterFilter("")
        setChildFilter("")
        pushParams({ masterTable: undefined, childTable: undefined, page: 1 })
      }}
    >
      <Field>
        <FieldLabel htmlFor="filter-master">Tabela mestre</FieldLabel>
        <TotvsDictionaryTableSelect
          id="filter-master"
          value={masterFilter}
          onChange={setMasterFilter}
          searchTables={searchTableLinkTables}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="filter-child">Tabela filha</FieldLabel>
        <TotvsDictionaryTableSelect
          id="filter-child"
          value={childFilter}
          onChange={setChildFilter}
          searchTables={searchTableLinkTables}
        />
      </Field>
    </DataTableFilterPanel>
  )

  const entryDialog = (
    <Dialog
      open={editDialog.open}
      onOpenChange={(open) => {
        setEditDialog({ open, entity: open ? editing : undefined })
        if (!open) form.reset()
      }}
    >
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>{editing ? "Editar relacionamento" : "Novo relacionamento"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <DialogBody>
            <Field>
              <FieldLabel htmlFor="link-master-table">Tabela mestre</FieldLabel>
              <Controller
                control={form.control}
                name="masterTable"
                render={({ field, fieldState }) => (
                  <TotvsDictionaryTableSelect
                    id="link-master-table"
                    freeSolo
                    value={field.value}
                    onChange={(v) => field.onChange(v)}
                    searchTables={searchTableLinkTables}
                    aria-invalid={!!fieldState.error}
                  />
                )}
              />
              <FieldError errors={[form.formState.errors.masterTable]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="link-child-table">Tabela filha</FieldLabel>
              <Controller
                control={form.control}
                name="childTable"
                render={({ field, fieldState }) => (
                  <TotvsDictionaryTableSelect
                    id="link-child-table"
                    freeSolo
                    value={field.value}
                    onChange={(v) => field.onChange(v)}
                    searchTables={searchTableLinkTables}
                    aria-invalid={!!fieldState.error}
                  />
                )}
              />
              <FieldError errors={[form.formState.errors.childTable]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="link-master-field">Campo mestre (vários separados por vírgula)</FieldLabel>
              <Input
                id="link-master-field"
                className="font-mono"
                {...form.register("masterField")}
                placeholder="Ex: CODCOLIGADA,CHAPA"
                aria-invalid={!!form.formState.errors.masterField}
              />
              <FieldError errors={[form.formState.errors.masterField]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="link-child-field">Campo filho (vários separados por vírgula)</FieldLabel>
              <Input
                id="link-child-field"
                className="font-mono"
                {...form.register("childField")}
                placeholder="Ex: CODCOLIGADA,CHAPA"
                aria-invalid={!!form.formState.errors.childField}
              />
              <FieldError errors={[form.formState.errors.childField]} />
            </Field>
            {joinPreview && (
              <div className="rounded-md border bg-muted p-3 text-xs">
                <p className="mb-1 text-muted-foreground">
                  Prévia do join (o 1º campo mestre liga com o 1º campo filho, e assim por diante):
                </p>
                <pre className="whitespace-pre-wrap font-mono">{joinPreview}</pre>
              </div>
            )}
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => (form.reset(), setEditDialog({ open: false }))}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Salvar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )

  return (
    <>
      <PageHeader
        title="Relacionamentos de tabelas RM"
        description={`Vínculos mestre → filha da GLINKSREL (${meta.total.toLocaleString("pt-BR")} registros) — tabelas e campos relacionados do TOTVS RM`}
      />

      <TableLinksDiagramDialog open={diagramOpen} onOpenChange={setDiagramOpen} initialTable={filters.masterTable ?? filters.childTable ?? ""} />
      <DataTable
        refreshing={isPending}
        columns={columns}
        data={optimisticRows(rows)}
        page={meta.page}
        pageSize={meta.pageSize}
        total={meta.total}
        pageCount={meta.totalPages}
        onPageChange={(p) => pushParams({ page: p })}
        onPageSizeChange={(ps) => pushParams({ pageSize: ps, page: 1 })}
        searchPlaceholder="Buscar por tabela ou campo..."
        searchDefaultValue={filters.search}
        onSearch={(v) => pushParams({ search: v || undefined, page: 1 })}
        toolbarActions={
          <>
            <Button variant="outline" onClick={() => setDiagramOpen(true)}>
              <Network className="h-4 w-4 mr-2" /> Diagrama
            </Button>
            {canCreate && (
              <Button onClick={() => setEditDialog({ open: true })}>
                <Plus className="h-4 w-4 mr-2" /> Novo relacionamento
              </Button>
            )}
          </>
        }
        processExportActions={
          <>
            <DropdownMenuItem onClick={() => download("csv")}>
              <FileText /> Relacionamentos (.csv)
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => download("xlsx")}>
              <FileSpreadsheet /> Relacionamentos (.xlsx)
            </DropdownMenuItem>
          </>
        }
        processActions={
          canCreate ? (
            <DropdownMenuItem onClick={() => setImportOpen(true)}>
              <FileUp /> Importar relacionamentos (.csv/.xlsx)
            </DropdownMenuItem>
          ) : undefined
        }
        filterPanel={filterPanel}
        sort={sort}
        onSortChange={onSortChange}
        sortableColumns={SORTABLE_COLUMNS}
        emptyMessage="Nenhum relacionamento cadastrado. Use Processos > Importar relacionamentos para carregar a planilha GLINKSREL."
        bulkDelete={
          !canDelete
            ? undefined
            : {
                getId: (row) => row.id,
                getRowLabel: (row) => `${row.masterTable} → ${row.childTable}`,
                action: bulkDeleteTableLinks,
                onSuccess: () => refresh(),
              }
        }
      />

      {entryDialog}

      <TotvsTableLinksImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        canReplace={canDelete}
        onImported={refresh}
      />

      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ open, id: deleteDialog.id })}
        title="Excluir relacionamento"
        description={`Excluir o vínculo ${deleteDialog.id?.split("|").slice(0, 2).join(" → ") ?? "selecionado"}? Esta ação não pode ser desfeita.`}
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => deleteDialog.id && handleDelete(deleteDialog.id)}
      />
    </>
  )
}
