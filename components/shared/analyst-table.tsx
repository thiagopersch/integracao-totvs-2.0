"use client"

import { useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { useForm, Controller, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { useAppTheme } from "@/hooks/use-app-theme"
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
import { Label } from "@/components/ui/label"
import { MultiSelect } from "@/components/ui/multi-select"
import { branchItems, pruneBranchIds, type BranchOption } from "@/lib/branches"
import { Field, FieldLabel, FieldError } from "@/components/ui/field"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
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
import { deleteAnalyst, createAnalyst, updateAnalyst, bulkDeleteAnalysts, setAnalystStatus } from "@/actions/analysts"
import { createAnalystSchema, updateAnalystSchema, type CreateAnalystInput } from "@/schemas/analyst.schema"
import { formatPhone, formatDecimal } from "@/lib/masks"
import { getBadgeTextColor, randomColor } from "@/lib/colors"
import { toast } from "@/lib/toast"
import { useCrudTable } from "@/hooks/use-crud-table"
import { useHasPermission } from "@/hooks/use-permissions"
import type { Analyst } from "@/generated/prisma/client"
import type { PaginationMeta } from "@/types/common"

type AnalystRow = Analyst & { contractsCount: number }

interface AnalystTableProps {
  data: AnalystRow[]
  meta: PaginationMeta
  /** Visible registries for the filters (analysts link to them through their demands). */
  clients?: { id: string; name: string; color: string }[]
  branches?: BranchOption[]
  requesters?: { id: string; name: string; color: string; clientIds: string[] }[]
}

const LEVEL_OPTIONS = [1, 2, 3, 4, 5]

const SORTABLE_COLUMNS = ["name", "role", "team", "level", "status"]

type AnalystTab = "identificacao" | "funcao" | "visual"

/** Tab that holds each field — a failed submit opens the tab of the first invalid field. */
const ANALYST_FIELD_TAB: Record<string, AnalystTab> = {
  status: "identificacao",
  name: "identificacao",
  email: "identificacao",
  phone: "identificacao",
  role: "funcao",
  team: "funcao",
  hourlyRate: "funcao",
  excessHourlyRate: "funcao",
  taxRate: "funcao",
  level: "funcao",
  color: "visual",
}

export function AnalystTable({ data, meta, clients = [], branches = [], requesters = [] }: AnalystTableProps) {
  const { resolvedTheme } = useAppTheme()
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
  } = useCrudTable<AnalystRow>({
    deleteAction: deleteAnalyst,
    setStatusAction: setAnalystStatus,
    deleteSuccessMessage: "Analista excluído com sucesso",
    defaultSort: { field: "name", direction: "asc" },
  })
  const canCreate = useHasPermission("analysts", "create")
  const canUpdate = useHasPermission("analysts", "update")
  const canDelete = useHasPermission("analysts", "delete")
  const [loading, setLoading] = useState(false)
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "")
  const [clientFilter, setClientFilter] = useState<string[]>(() => (searchParams.get("clientId") || "").split(",").filter(Boolean))
  const [branchFilter, setBranchFilter] = useState<string[]>(() => (searchParams.get("branchId") || "").split(",").filter(Boolean))
  const [requesterFilter, setRequesterFilter] = useState<string[]>(() => (searchParams.get("requesterId") || "").split(",").filter(Boolean))
  const filterBranchItems = branchItems(branches, clients, clientFilter)
  const [newColor, setNewColor] = useState(randomColor)
  const [tab, setTab] = useState<AnalystTab>("identificacao")

  const form = useForm<CreateAnalystInput>({
    mode: "onChange",
    resolver: zodResolver(editDialog.entity ? updateAnalystSchema : createAnalystSchema) as Resolver<CreateAnalystInput>,
    values: editDialog.entity
      ? {
          name: editDialog.entity.name,
          email: editDialog.entity.email || "",
          phone: editDialog.entity.phone || "",
          role: editDialog.entity.role || "",
          hourlyRate: editDialog.entity.hourlyRate ?? 0,
          excessHourlyRate: editDialog.entity.excessHourlyRate ?? 0,
          taxRate: editDialog.entity.taxRate ?? undefined,
          team: editDialog.entity.team || "",
          color: editDialog.entity.color,
          level: editDialog.entity.level,
          status: editDialog.entity.status,
        }
      : {
          name: "",
          email: "",
          phone: "",
          role: "",
          hourlyRate: 0,
          excessHourlyRate: 0,
          taxRate: undefined,
          team: "",
          color: newColor,
          level: 1,
          status: true,
        },
  })

  async function onSubmit(data: CreateAnalystInput) {
    setLoading(true)
    const formData = new FormData()
    Object.entries(data).forEach(([key, value]) => {
      if (value !== undefined) formData.append(key, String(value))
    })

    const result = editDialog.entity
      ? await updateAnalyst(editDialog.entity.id, formData)
      : await createAnalyst(formData)

    if (result.success) {
      toast.success(editDialog.entity ? "Analista atualizado" : "Analista criado")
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
    setTab("identificacao")
    setEditDialog({ open: false })
  }

  const columns: ColumnDef<AnalystRow>[] = useMemo(() => {
    const columns: ColumnDef<AnalystRow>[] = [
    createSelectColumn<AnalystRow>(),
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => {
        const status = row.getValue("status") as boolean
        return <Badge variant={status ? "success" : "destructive"}>{status ? "Ativo" : "Inativo"}</Badge>
      },
    },
    {
      accessorKey: "name",
      header: "Nome",
      cell: ({ row }) => (
        <Badge
          style={{
            backgroundColor: `${row.original.color}22`,
            borderColor: row.original.color,
            color: getBadgeTextColor(row.original.color, resolvedTheme === "dark"),
          }}
          variant="outline"
        >
          <TruncatedText text={row.original.name} />
        </Badge>
      ),
    },
    { accessorKey: "role", header: "Cargo", cell: ({ row }) => row.getValue("role") || "-" },
    { accessorKey: "team", header: "Time", cell: ({ row }) => row.getValue("team") || "-" },
    { accessorKey: "level", header: "Nível" },
    { accessorKey: "contractsCount", header: "Contratos", cell: ({ row }) => row.original.contractsCount },
  ]

  const actionsColumn: ColumnDef<AnalystRow> = {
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
  }, [canUpdate, canDelete, setEditDialog, setDeleteDialog, handleToggleStatus, resolvedTheme])

  const newDialog = (
    <Dialog
      open={editDialog.open}
      onOpenChange={(open) => {
        setEditDialog({ open, entity: open ? editDialog.entity : undefined })
        if (open && !editDialog.entity) setNewColor(randomColor())
        if (!open) {
          form.reset()
          setTab("identificacao")
        }
      }}
    >
      <DialogTrigger render={<Button><Plus className="h-4 w-4 mr-2" /> Novo Analista</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editDialog.entity ? "Editar Analista" : "Novo Analista"}</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={form.handleSubmit(onSubmit, (errors) => {
            const first = Object.keys(errors)[0]
            if (first) setTab(ANALYST_FIELD_TAB[first] ?? "identificacao")
          })}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
        <DialogBody>
          <Tabs value={tab} onValueChange={(v) => setTab(v as AnalystTab)}>
            <TabsList className="w-full">
              <TabsTrigger value="identificacao" className="flex-1">Identificação</TabsTrigger>
              <TabsTrigger value="funcao" className="flex-1">Função</TabsTrigger>
              <TabsTrigger value="visual" className="flex-1">Identidade visual</TabsTrigger>
            </TabsList>
            <TabsContent value="identificacao" className="mt-4 space-y-4">
              <div className="flex items-center gap-2">
                <Controller
                  control={form.control}
                  name="status"
                  render={({ field }) => (
                    <Checkbox id="status" checked={field.value ?? true} onCheckedChange={(v) => field.onChange(!!v)} />
                  )}
                />
                <Label htmlFor="status">Analista ativo</Label>
              </div>
              <Field>
                <FieldLabel htmlFor="name">Nome</FieldLabel>
                <Input id="name" {...form.register("name")} placeholder="Nome do analista" aria-invalid={!!form.formState.errors.name} />
                <FieldError errors={[form.formState.errors.name]} />
              </Field>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="email">E-mail</FieldLabel>
                  <Input id="email" type="email" {...form.register("email")} placeholder="email@exemplo.com" aria-invalid={!!form.formState.errors.email} />
                  <FieldError errors={[form.formState.errors.email]} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="phone">Telefone</FieldLabel>
                  <Controller
                    control={form.control}
                    name="phone"
                    render={({ field }) => (
                      <Input
                        id="phone"
                        value={field.value ?? ""}
                        onChange={(e) => field.onChange(formatPhone(e.target.value))}
                        placeholder="(00) 00000-0000"
                        aria-invalid={!!form.formState.errors.phone}
                      />
                    )}
                  />
                  <FieldError errors={[form.formState.errors.phone]} />
                </Field>
              </div>
            </TabsContent>
            <TabsContent value="funcao" className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="role">Cargo</FieldLabel>
                  <Input id="role" {...form.register("role")} placeholder="Ex: Analista" />
                </Field>
                <Field>
                  <FieldLabel htmlFor="team">Time</FieldLabel>
                  <Input id="team" {...form.register("team")} placeholder="Ex: Suporte" />
                </Field>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="hourlyRate">Valor/hora</FieldLabel>
                  <Controller
                    control={form.control}
                    name="hourlyRate"
                    render={({ field }) => (
                      <Input
                        id="hourlyRate"
                        inputMode="decimal"
                        value={formatDecimal(String(Math.round((field.value || 0) * 100)))}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, "")
                          field.onChange(digits ? Number(digits) / 100 : 0)
                        }}
                        placeholder="0,00"
                        aria-invalid={!!form.formState.errors.hourlyRate}
                      />
                    )}
                  />
                  <FieldError errors={[form.formState.errors.hourlyRate]} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="excessHourlyRate">Valor/hora excedente</FieldLabel>
                  <Controller
                    control={form.control}
                    name="excessHourlyRate"
                    render={({ field }) => (
                      <Input
                        id="excessHourlyRate"
                        inputMode="decimal"
                        value={formatDecimal(String(Math.round((field.value || 0) * 100)))}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, "")
                          field.onChange(digits ? Number(digits) / 100 : 0)
                        }}
                        placeholder="0,00"
                        aria-invalid={!!form.formState.errors.excessHourlyRate}
                      />
                    )}
                  />
                  <FieldError errors={[form.formState.errors.excessHourlyRate]} />
                </Field>
                <Field>
                  <FieldLabel
                    htmlFor="taxRate"
                    hint="Percentual de imposto (ex.: imposto de renda) que o analista paga ao governo sobre o valor bruto recebido. O dashboard financeiro usa para calcular o líquido."
                  >
                    Alíquota de desconto (%)
                  </FieldLabel>
                  <Controller
                    control={form.control}
                    name="taxRate"
                    render={({ field }) => (
                      <Input
                        id="taxRate"
                        inputMode="decimal"
                        value={field.value == null ? "" : formatDecimal(String(Math.round(field.value * 100)))}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, "")
                          field.onChange(digits ? Math.min(100, Number(digits) / 100) : undefined)
                        }}
                        placeholder="0,00"
                        aria-invalid={!!form.formState.errors.taxRate}
                      />
                    )}
                  />
                  <FieldError errors={[form.formState.errors.taxRate]} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="level">Nível</FieldLabel>
                  <Select
                    items={LEVEL_OPTIONS.map((l) => ({ value: String(l), label: String(l) }))}
                    value={String(form.watch("level") || 1)}
                    onValueChange={(v) => form.setValue("level", Number(v) || 1, { shouldValidate: true })}
                  >
                    <SelectTrigger className="w-full" aria-invalid={!!form.formState.errors.level}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {LEVEL_OPTIONS.map((l) => (
                        <SelectItem key={l} value={String(l)}>{l}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldError errors={[form.formState.errors.level]} />
                </Field>
              </div>
            </TabsContent>
            <TabsContent value="visual" className="mt-4 space-y-4">
              <Field>
                <FieldLabel htmlFor="color">Cor</FieldLabel>
                <Input id="color" type="color" className="h-10 p-1" style={{ width: "30%" }} {...form.register("color")} />
                <FieldError errors={[form.formState.errors.color]} />
              </Field>
            </TabsContent>
          </Tabs>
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
          status: statusFilter || undefined,
          clientId: clientFilter.length ? clientFilter.join(",") : undefined,
          branchId: pruneBranchIds(branchFilter, branches, clientFilter).join(",") || undefined,
          requesterId: requesterFilter.length ? requesterFilter.join(",") : undefined,
          page: 1,
        })
      }
      onClear={() => {
        setStatusFilter("")
        setClientFilter([])
        setBranchFilter([])
        setRequesterFilter([])
        pushParams({ status: undefined, clientId: undefined, branchId: undefined, requesterId: undefined, page: 1 })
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
      <PageHeader title="Analistas" description="Gerenciar analistas" />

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
        searchPlaceholder="Buscar por nome ou e-mail..."
        onSearch={(v) => pushParams({ search: v || undefined, page: 1 })}
        toolbarActions={canCreate ? newDialog : undefined}
        filterPanel={filterPanel}
        sort={sort}
        onSortChange={onSortChange}
        sortableColumns={SORTABLE_COLUMNS}
        bulkDelete={
          canDelete
            ? {
                getId: (row) => row.id,
                getRowLabel: (row) => row.name,
                action: bulkDeleteAnalysts,
                onSuccess: () => refresh(),
              }
            : undefined
        }
      />

      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ open, id: deleteDialog.id })}
        title="Excluir Analista"
        description="Tem certeza que deseja excluir este analista? Esta ação pode ser revertida posteriormente."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => deleteDialog.id && handleDelete(deleteDialog.id)}
      />
    </>
  )
}
