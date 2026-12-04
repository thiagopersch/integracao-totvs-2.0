"use client"

import { useMemo, useState } from "react"
import { useForm, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import type { ColumnDef } from "@tanstack/react-table"
import { DataTable } from "@/components/shared/data-table"
import { DataTableFilterPanel } from "@/components/shared/data-table-filter-panel"
import { PageHeader } from "@/components/shared/page-header"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { EntityActionsCell } from "@/components/shared/entity-actions-cell"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { FieldError, Field, FieldLabel } from "@/components/ui/field"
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Plus, Loader2, ChevronDown, ChevronRight } from "lucide-react"
import {
  createSoapEndpointType,
  updateSoapEndpointType,
  deleteSoapEndpointType,
  createSoapEndpointMethod,
  updateSoapEndpointMethod,
  deleteSoapEndpointMethod,
} from "@/actions/admin/soap-endpoints"
import {
  createSoapEndpointTypeSchema,
  updateSoapEndpointTypeSchema,
  createSoapEndpointMethodSchema,
  updateSoapEndpointMethodSchema,
  type CreateSoapEndpointTypeInput,
  type CreateSoapEndpointMethodInput,
} from "@/schemas/soap-endpoint.schema"
import { toast } from "@/lib/toast"
import { useCrudTable } from "@/hooks/use-crud-table"
import { useHasPermission } from "@/hooks/use-permissions"
import type { SoapEndpointType, SoapEndpointMethod } from "@/generated/prisma/client"
import type { PaginationMeta } from "@/types/common"
import { WithTooltip } from "@/components/shared/with-tooltip"

type SoapEndpointTypeWithMethods = SoapEndpointType & { methods: SoapEndpointMethod[] }

interface SoapEndpointTableProps {
  data: SoapEndpointTypeWithMethods[]
  meta: PaginationMeta
  filterOptions: { types: string[]; suffixes: string[]; methods: string[] }
}

const SORTABLE_COLUMNS = ["type", "label", "suffix", "active"]

export function SoapEndpointTable({ data, meta, filterOptions }: SoapEndpointTableProps) {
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
  } = useCrudTable<SoapEndpointTypeWithMethods>({
    deleteAction: deleteSoapEndpointType,
    deleteSuccessMessage: "Tipo de endpoint excluído com sucesso",
    defaultSort: { field: "type", direction: "asc" },
  })
  const canManage = useHasPermission("soap_endpoints", "manage")
  const [expandedTypeId, setExpandedTypeId] = useState<string | null>(null)
  const [typeFilter, setTypeFilter] = useState(searchParams.get("type") || "")
  const [suffixFilter, setSuffixFilter] = useState(searchParams.get("suffix") || "")
  const [methodFilter, setMethodFilter] = useState(searchParams.get("method") || "")
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "")
  const [methodDeleteId, setMethodDeleteId] = useState<string | null>(null)
  const [methodDialog, setMethodDialog] = useState<{
    open: boolean
    endpointTypeId?: string
    method?: SoapEndpointMethod
  }>({ open: false })
  const [loading, setLoading] = useState(false)

  const typeForm = useForm<CreateSoapEndpointTypeInput>({
    mode: "onChange",
    resolver: zodResolver(
      editDialog.entity ? updateSoapEndpointTypeSchema : createSoapEndpointTypeSchema
    ) as Resolver<CreateSoapEndpointTypeInput>,
    values: editDialog.entity
      ? {
          type: editDialog.entity.type,
          label: editDialog.entity.label,
          suffix: editDialog.entity.suffix,
          active: editDialog.entity.active,
        }
      : { type: "", label: "", suffix: "", active: true },
  })

  const methodForm = useForm<CreateSoapEndpointMethodInput>({
    mode: "onChange",
    resolver: zodResolver(
      methodDialog.method ? updateSoapEndpointMethodSchema : createSoapEndpointMethodSchema
    ) as Resolver<CreateSoapEndpointMethodInput>,
    values: methodDialog.method
      ? {
          endpointTypeId: methodDialog.method.endpointTypeId,
          method: methodDialog.method.method,
          label: methodDialog.method.label,
          sortOrder: methodDialog.method.sortOrder,
          active: methodDialog.method.active,
        }
      : { endpointTypeId: methodDialog.endpointTypeId || "", method: "", label: "", sortOrder: 0, active: true },
  })

  async function onTypeSubmit(data: CreateSoapEndpointTypeInput) {
    setLoading(true)
    const formData = new FormData()
    Object.entries(data).forEach(([key, value]) => {
      if (value !== undefined) formData.append(key, String(value))
    })

    const result = editDialog.entity
      ? await updateSoapEndpointType(editDialog.entity.id, formData)
      : await createSoapEndpointType(formData)

    if (result.success) {
      toast.success(editDialog.entity ? "Tipo de endpoint atualizado" : "Tipo de endpoint criado")
      typeForm.reset()
      setEditDialog({ open: false })
      refresh()
    } else {
      toast.error(result.error || "Erro ao salvar")
    }
    setLoading(false)
  }

  async function onMethodSubmit(data: CreateSoapEndpointMethodInput) {
    setLoading(true)
    const formData = new FormData()
    Object.entries(data).forEach(([key, value]) => {
      if (value !== undefined) formData.append(key, String(value))
    })

    const result = methodDialog.method
      ? await updateSoapEndpointMethod(methodDialog.method.id, formData)
      : await createSoapEndpointMethod(formData)

    if (result.success) {
      toast.success(methodDialog.method ? "Método atualizado" : "Método criado")
      setMethodDialog({ open: false })
      refresh()
    } else {
      toast.error(result.error || "Erro ao salvar")
    }
    setLoading(false)
  }

  async function handleMethodDelete(id: string) {
    const result = await deleteSoapEndpointMethod(id)
    if (result.success) {
      toast.success("Método excluído com sucesso")
      refresh()
    } else {
      toast.error(result.error || "Erro ao excluir")
    }
    setMethodDeleteId(null)
  }

  function openMethodDialog(endpointTypeId: string, method?: SoapEndpointMethod) {
    methodForm.reset({
      endpointTypeId: method?.endpointTypeId || endpointTypeId,
      method: method?.method || "",
      label: method?.label || "",
      sortOrder: method?.sortOrder || 0,
      active: method?.active ?? true,
    })
    setMethodDialog({ open: true, endpointTypeId, method })
  }

  function handleTypeCancel() {
    typeForm.reset()
    setEditDialog({ open: false })
  }

  const columns: ColumnDef<SoapEndpointTypeWithMethods>[] = useMemo(() => {
    const columns: ColumnDef<SoapEndpointTypeWithMethods>[] = [
      {
        id: "expand",
        header: "",
        meta: { compact: true },
        cell: ({ row }) => (
          <WithTooltip label="Mostrar ou recolher os métodos">
            <Button
              aria-label="Mostrar ou recolher os métodos"
              type="button"
              variant="ghost"
              size="icon-sm"
              className="h-6 w-6"
              onClick={(e) => {
                e.stopPropagation()
                setExpandedTypeId(expandedTypeId === row.original.id ? null : row.original.id)
              }}
            >
              {expandedTypeId === row.original.id ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )}
            </Button>
          </WithTooltip>
        ),
      },
      {
        accessorKey: "active",
        header: "Status",
        cell: ({ row }) => {
          const active = row.getValue("active") as boolean
          return <Badge variant={active ? "success" : "destructive"}>{active ? "Ativo" : "Inativo"}</Badge>
        },
      },
      { accessorKey: "type", header: "Tipo" },
      { accessorKey: "label", header: "Label" },
      {
        accessorKey: "suffix",
        header: "Suffix",
        cell: ({ row }) => <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{row.getValue("suffix")}</code>,
      },
    ]

    const actionsColumn: ColumnDef<SoapEndpointTypeWithMethods> = {
      id: "actions",
      cell: ({ row }) => (
        <div onClick={(e) => e.stopPropagation()}>
          <EntityActionsCell
            onEdit={canManage ? () => setEditDialog({ open: true, entity: row.original }) : undefined}
            onDelete={canManage ? () => setDeleteDialog({ open: true, id: row.original.id }) : undefined}
          />
        </div>
      ),
    }
    if (canManage) columns.push(actionsColumn)
    return columns
  }, [expandedTypeId, setExpandedTypeId, canManage, setEditDialog, setDeleteDialog])

  const newDialog = (
    <Dialog
      open={editDialog.open}
      onOpenChange={(open) => {
        setEditDialog({ open, entity: open ? editDialog.entity : undefined })
        if (!open) typeForm.reset()
      }}
    >
      <DialogTrigger
        render={
          <Button>
            <Plus className="h-4 w-4 mr-2" /> Novo Tipo
          </Button>
        }
      />
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{editDialog.entity ? "Editar Tipo de Endpoint" : "Novo Tipo de Endpoint"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={typeForm.handleSubmit(onTypeSubmit)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <DialogBody>
            <Field>
              <FieldLabel htmlFor="type">Tipo</FieldLabel>
              <Input
                id="type"
                className="w-full"
                {...typeForm.register("type")}
                placeholder="Ex: NOTAFISCAL"
                aria-invalid={!!typeForm.formState.errors.type}
              />
              <FieldError errors={[typeForm.formState.errors.type]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="label">Label</FieldLabel>
              <Input
                id="label"
                className="w-full"
                {...typeForm.register("label")}
                placeholder="Ex: Nota Fiscal"
                aria-invalid={!!typeForm.formState.errors.label}
              />
              <FieldError errors={[typeForm.formState.errors.label]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="suffix">Suffix</FieldLabel>
              <Input
                id="suffix"
                className="w-full"
                {...typeForm.register("suffix")}
                placeholder="Ex: nota_fiscal"
                aria-invalid={!!typeForm.formState.errors.suffix}
              />
              <FieldError errors={[typeForm.formState.errors.suffix]} />
            </Field>
            <div className="flex items-center gap-2">
              <Checkbox
                id="active"
                checked={typeForm.watch("active")}
                onCheckedChange={(v) => typeForm.setValue("active", v === true)}
              />
              <Label htmlFor="active">Tipo ativo</Label>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={loading} onClick={handleTypeCancel}>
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
          type: typeFilter || undefined,
          suffix: suffixFilter || undefined,
          method: methodFilter || undefined,
          status: statusFilter || undefined,
          page: 1,
        })
      }
      onClear={() => {
        setTypeFilter("")
        setSuffixFilter("")
        setMethodFilter("")
        setStatusFilter("")
        pushParams({ type: undefined, suffix: undefined, method: undefined, status: undefined, page: 1 })
      }}
    >
      <Field>
        <FieldLabel>Tipo</FieldLabel>
        <Select
          items={[{ value: "all", label: "Todos" }, ...filterOptions.types.map((t) => ({ value: t, label: t }))]}
          value={typeFilter || "all"}
          onValueChange={(v) => setTypeFilter(v === "all" || !v ? "" : v)}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Todos" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            {filterOptions.types.map((t) => (
              <SelectItem key={t} value={t}>
                {t}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field>
        <FieldLabel>Suffix</FieldLabel>
        <Select
          items={[{ value: "all", label: "Todos" }, ...filterOptions.suffixes.map((s) => ({ value: s, label: s }))]}
          value={suffixFilter || "all"}
          onValueChange={(v) => setSuffixFilter(v === "all" || !v ? "" : v)}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Todos" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            {filterOptions.suffixes.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field>
        <FieldLabel>Método</FieldLabel>
        <Select
          items={[{ value: "all", label: "Todos" }, ...filterOptions.methods.map((m) => ({ value: m, label: m }))]}
          value={methodFilter || "all"}
          onValueChange={(v) => setMethodFilter(v === "all" || !v ? "" : v)}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Todos" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            {filterOptions.methods.map((m) => (
              <SelectItem key={m} value={m}>
                {m}
              </SelectItem>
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
    </DataTableFilterPanel>
  )

  return (
    <>
      <PageHeader title="Endpoints SOAP" description="Gerenciar tipos de endpoint e métodos SOAP" />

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
        searchPlaceholder="Buscar por label, tipo ou suffix..."
        onSearch={(v) => pushParams({ search: v || undefined, page: 1 })}
        toolbarActions={canManage ? newDialog : undefined}
        filterPanel={filterPanel}
        sort={sort}
        onSortChange={onSortChange}
        sortableColumns={SORTABLE_COLUMNS}
        emptyMessage="Nenhum tipo de endpoint encontrado."
        onRowClick={(row) => setExpandedTypeId((prev) => (prev === row.id ? null : row.id))}
        expandable={{
          isExpanded: (row) => row.id === expandedTypeId,
          renderExpanded: (endpointType) => (
            <div className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <h4 className="text-sm font-medium">Métodos</h4>
                {canManage && (
                  <Button size="sm" onClick={() => openMethodDialog(endpointType.id)}>
                    <Plus className="h-3 w-3 mr-1" /> Novo Método
                  </Button>
                )}
              </div>
              {endpointType.methods.length === 0 ? (
                <p className="text-sm text-muted-foreground py-2">Nenhum método cadastrado para este tipo.</p>
              ) : (
                <div className="rounded-md border bg-background">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Método</TableHead>
                        <TableHead>Label</TableHead>
                        <TableHead>Ordem</TableHead>
                        <TableHead>Status</TableHead>
                        {canManage && <TableHead className="w-[100px]">Ações</TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {[...endpointType.methods]
                        .sort((a, b) => a.sortOrder - b.sortOrder)
                        .map((method) => (
                          <TableRow key={method.id}>
                            <TableCell className="font-medium">{method.method}</TableCell>
                            <TableCell>{method.label}</TableCell>
                            <TableCell>{method.sortOrder}</TableCell>
                            <TableCell>
                              <Badge variant={method.active ? "success" : "destructive"}>
                                {method.active ? "Ativo" : "Inativo"}
                              </Badge>
                            </TableCell>
                            {canManage && (
                              <TableCell>
                                <EntityActionsCell
                                  onEdit={() => openMethodDialog(endpointType.id, method)}
                                  onDelete={() => setMethodDeleteId(method.id)}
                                />
                              </TableCell>
                            )}
                          </TableRow>
                        ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          ),
        }}
      />

      <Dialog
        open={methodDialog.open}
        onOpenChange={(open) => {
          setMethodDialog({
            open,
            endpointTypeId: open ? methodDialog.endpointTypeId : undefined,
            method: open ? methodDialog.method : undefined,
          })
          if (!open) methodForm.reset()
        }}
      >
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{methodDialog.method ? "Editar Método" : "Novo Método"}</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={methodForm.handleSubmit(onMethodSubmit)}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <DialogBody>
              <input type="hidden" {...methodForm.register("endpointTypeId")} />
              <Field>
                <FieldLabel htmlFor="method">Método</FieldLabel>
                <Input
                  id="method"
                  className="w-full"
                  {...methodForm.register("method")}
                  placeholder="Ex: GETSCHEMA"
                  aria-invalid={!!methodForm.formState.errors.method}
                />
                <FieldError errors={[methodForm.formState.errors.method]} />
              </Field>
              <Field>
                <FieldLabel htmlFor="methodLabel">Label</FieldLabel>
                <Input
                  id="methodLabel"
                  className="w-full"
                  {...methodForm.register("label")}
                  placeholder="Ex: Obter Schema"
                  aria-invalid={!!methodForm.formState.errors.label}
                />
                <FieldError errors={[methodForm.formState.errors.label]} />
              </Field>
              <Field>
                <FieldLabel htmlFor="sortOrder">Ordem</FieldLabel>
                <Input
                  id="sortOrder"
                  type="number"
                  className="w-full"
                  {...methodForm.register("sortOrder", { valueAsNumber: true })}
                  placeholder="0"
                />
              </Field>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="methodActive"
                  checked={methodForm.watch("active")}
                  onCheckedChange={(v) => methodForm.setValue("active", v === true)}
                />
                <Label htmlFor="methodActive">Método ativo</Label>
              </div>
            </DialogBody>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={loading}
                onClick={() => {
                  methodForm.reset()
                  setMethodDialog({ open: false })
                }}
              >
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

      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ open, id: deleteDialog.id })}
        title="Excluir Tipo de Endpoint"
        description="Tem certeza que deseja excluir este tipo de endpoint? Os métodos associados também serão desativados."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => deleteDialog.id && handleDelete(deleteDialog.id)}
      />

      <ConfirmDialog
        open={!!methodDeleteId}
        onOpenChange={(open) => !open && setMethodDeleteId(null)}
        title="Excluir Método"
        description="Tem certeza que deseja excluir este método? Esta ação pode ser revertida posteriormente."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => methodDeleteId && handleMethodDelete(methodDeleteId)}
      />
    </>
  )
}
