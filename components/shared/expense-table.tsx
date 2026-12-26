"use client"

import { useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { useForm, useWatch, Controller, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { DataTable } from "@/components/shared/data-table"
import { PageHeader } from "@/components/shared/page-header"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { EntityActionsCell } from "@/components/shared/entity-actions-cell"
import { createSelectColumn } from "@/components/shared/select-column"
import { TruncatedText } from "@/components/shared/truncated-text"
import { ClientSelect, type ClientSelectOption } from "@/components/shared/client-select"
import { ColorBadge } from "@/components/shared/color-badge"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Field, FieldLabel, FieldError } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { FreeAutocomplete } from "@/components/ui/free-autocomplete"
import { AsyncAutocomplete } from "@/components/ui/async-autocomplete"
import { DataTableFilterPanel } from "@/components/shared/data-table-filter-panel"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Plus, Loader2, Paperclip, Repeat, Copy, CircleCheck, CircleDashed } from "lucide-react"
import { ATTACHMENT_EXTENSIONS } from "@/lib/demand-attachments"
import { createExpense, updateExpense, deleteExpense, bulkDeleteExpenses, launchRecurringExpenses, setExpenseApproval, setExpensePaid } from "@/actions/expenses"
import { createExpenseSchema, type CreateExpenseInput } from "@/schemas/expense.schema"
import { formatDecimal } from "@/lib/masks"
import { toast } from "@/lib/toast"
import { useCrudTable } from "@/hooks/use-crud-table"
import { useHasPermission } from "@/hooks/use-permissions"
import type { PaginationMeta } from "@/types/common"

export interface ExpenseRow {
  id: string
  category: string
  description: string
  amount: number
  period: string
  supplier: string | null
  notes: string | null
  dueDate: string | null
  paidAt: string | null
  clientId: string | null
  projectId: string | null
  reimbursable: boolean
  recurring: boolean
  receiptName: string | null
  approval: string | null
  client: { id: string; name: string; color: string } | null
}

interface ExpenseTableProps {
  data: ExpenseRow[]
  meta: PaginationMeta
  clients: ClientSelectOption[]
  /** Active categories and what was already typed — suggested while typing. */
  categories: string[]
  suggestions: { descriptions: string[]; suppliers: string[] }
  /** Totals of everything the filters match. */
  summary: { total: number; open: number; reimbursable: number }
}

const APPROVAL_LABELS: Record<string, string> = { PENDING: "Aguarda aprovação", APPROVED: "Aprovada", REJECTED: "Recusada" }

const SORTABLE_COLUMNS = ["period", "category", "description", "amount", "supplier", "dueDate"]
const ALL = "all"

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

/** "2026-12" → "12/2026". */
function formatPeriod(period: string) {
  const [year, month] = period.split("-")
  return `${month}/${year}`
}

function today() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
}

const currentPeriod = () => today().slice(0, 7)

/** "2026-12-31" → "31/12/2026". */
const formatDay = (day: string) => day.split("-").reverse().join("/")

export function ExpenseTable({ data, meta, clients, categories, suggestions, summary }: ExpenseTableProps) {
  const { searchParams, deleteDialog, setDeleteDialog, editDialog, setEditDialog, pushParams, handleDelete, sort, onSortChange, refresh, isPending, optimisticRows } =
    useCrudTable<ExpenseRow>({
      deleteAction: deleteExpense,
      deleteSuccessMessage: "Despesa excluída com sucesso",
      defaultSort: { field: "period", direction: "desc" },
    })
  const canCreate = useHasPermission("expenses", "create")
  const canUpdate = useHasPermission("expenses", "update")
  const canDelete = useHasPermission("expenses", "delete")
  const canApprove = useHasPermission("expenses", "approve")

  async function decide(id: string, approved: boolean) {
    const result = await setExpenseApproval(id, approved)
    if (!result.success) return void toast.error(result.error)
    toast.success(approved ? "Despesa aprovada" : "Despesa recusada")
    refresh()
  }
  const [loading, setLoading] = useState(false)
  const [receipt, setReceipt] = useState<File | null>(null)
  const [launching, setLaunching] = useState(false)
  const readFilters = () => ({
    category: searchParams.get("category") ?? "",
    client: searchParams.get("client") ?? "",
    payment: searchParams.get("payment") ?? "",
    period: searchParams.get("period") ?? "",
  })
  const [filters, setFilters] = useState(readFilters)
  const setFilter = (key: keyof ReturnType<typeof readFilters>, value: string) => setFilters((prev) => ({ ...prev, [key]: value }))

  async function togglePaid(row: ExpenseRow) {
    const result = await setExpensePaid(row.id, row.paidAt ? null : today())
    if (!result.success) return void toast.error(result.error)
    toast.success(row.paidAt ? "Despesa marcada como em aberto" : "Despesa marcada como paga")
    refresh()
  }

  const emptyValues: CreateExpenseInput = { category: "", description: "", amount: 0, period: currentPeriod(), supplier: null, notes: null, dueDate: null, paidAt: null, clientId: null, projectId: null, reimbursable: false, recurring: false }
  const form = useForm<CreateExpenseInput>({
    mode: "onChange",
    resolver: zodResolver(createExpenseSchema) as Resolver<CreateExpenseInput>,
    values: editDialog.entity
      ? {
          category: editDialog.entity.category,
          description: editDialog.entity.description,
          amount: editDialog.entity.amount,
          period: editDialog.entity.period,
          supplier: editDialog.entity.supplier,
          notes: editDialog.entity.notes,
          dueDate: editDialog.entity.dueDate,
          paidAt: editDialog.entity.paidAt,
          clientId: editDialog.entity.clientId,
          projectId: editDialog.entity.projectId,
          reimbursable: editDialog.entity.reimbursable,
          recurring: editDialog.entity.recurring,
        }
      : emptyValues,
  })

  async function onSubmit(values: CreateExpenseInput) {
    setLoading(true)
    const formData = new FormData()
    formData.append("category", values.category)
    formData.append("description", values.description)
    formData.append("amount", String(values.amount))
    formData.append("period", values.period)
    formData.append("supplier", values.supplier ?? "")
    formData.append("notes", values.notes ?? "")
    formData.append("dueDate", values.dueDate ?? "")
    formData.append("paidAt", values.paidAt ?? "")
    formData.append("clientId", values.clientId ?? "")
    formData.append("projectId", values.projectId ?? "")
    formData.append("reimbursable", String(!!values.reimbursable))
    formData.append("recurring", String(!!values.recurring))
    if (receipt) formData.append("receipt", receipt)

    const result = editDialog.entity?.id ? await updateExpense(editDialog.entity.id, formData) : await createExpense(formData)

    if (result.success) {
      toast.success(editDialog.entity?.id ? "Despesa atualizada" : "Despesa criada")
      form.reset()
      setReceipt(null)
      setEditDialog({ open: false })
      refresh()
    } else {
      toast.error(result.error || "Erro ao salvar")
    }
    setLoading(false)
  }

  async function launchRecurring() {
    setLaunching(true)
    try {
      const result = await launchRecurringExpenses(currentPeriod())
      if (!result.success) return void toast.error(result.error)
      toast.success(result.count ? `${result.count} despesa(s) recorrente(s) lançada(s)` : "Nada a lançar: o mês já tem as recorrentes")
      refresh()
    } finally {
      setLaunching(false)
    }
  }

  function handleCancel() {
    setReceipt(null)
    form.reset()
    setEditDialog({ open: false })
  }

  const columns: ColumnDef<ExpenseRow>[] = useMemo(() => {
    const cols: ColumnDef<ExpenseRow>[] = [
      createSelectColumn<ExpenseRow>(),
      { accessorKey: "period", header: "Mês", cell: ({ row }) => formatPeriod(row.original.period) },
      { accessorKey: "category", header: "Categoria", cell: ({ row }) => <TruncatedText text={row.original.category} /> },
      { accessorKey: "description", header: "Descrição", cell: ({ row }) => <TruncatedText text={row.original.description} /> },
      { accessorKey: "supplier", header: "Fornecedor", cell: ({ row }) => <TruncatedText text={row.original.supplier ?? "—"} /> },
      {
        id: "client",
        header: "Cliente",
        cell: ({ row }) =>
          row.original.client ? (
            <ColorBadge label={row.original.client.name} color={row.original.client.color} solid className="max-w-full" />
          ) : (
            <span className="text-muted-foreground">Geral</span>
          ),
      },
      { accessorKey: "amount", header: "Valor", cell: ({ row }) => <span className="tabular-nums">{brl(row.original.amount)}</span> },
      { accessorKey: "dueDate", header: "Vencimento", cell: ({ row }) => (row.original.dueDate ? formatDay(row.original.dueDate) : "—") },
      {
        id: "payment",
        header: "Pagamento",
        cell: ({ row }) => {
          const { paidAt, dueDate } = row.original
          if (paidAt) return <ColorBadge label={`Paga em ${formatDay(paidAt)}`} color="#22c55e" />
          return dueDate && dueDate < today() ? <ColorBadge label="Vencida" color="#ef4444" /> : <ColorBadge label="Em aberto" color="#f59e0b" />
        },
      },
      {
        id: "marks",
        header: "Observação",
        cell: ({ row }) => (
          <span className="flex items-center gap-2">
            {[
              row.original.approval && APPROVAL_LABELS[row.original.approval],
              row.original.reimbursable && "Reembolsável",
              row.original.recurring && "Recorrente",
            ]
              .filter(Boolean)
              .join(" · ")}
            {row.original.receiptName && (
              <a href={`/api/expenses/${row.original.id}/receipt`} aria-label={`Baixar ${row.original.receiptName}`} title={row.original.receiptName}>
                <Paperclip className="h-4 w-4" />
              </a>
            )}
          </span>
        ),
      },
    ]
    if (canUpdate || canDelete || canApprove) {
      cols.push({
        id: "actions",
        cell: ({ row }) => (
          <EntityActionsCell
            onEdit={canUpdate ? () => setEditDialog({ open: true, entity: row.original }) : undefined}
            onDelete={canDelete ? () => setDeleteDialog({ open: true, id: row.original.id }) : undefined}
            extraItems={
              <>
                {canUpdate && (
                  <DropdownMenuItem onClick={() => togglePaid(row.original)}>
                    {row.original.paidAt ? <CircleDashed className="h-4 w-4 mr-2" /> : <CircleCheck className="h-4 w-4 mr-2" />}
                    {row.original.paidAt ? "Marcar como em aberto" : "Marcar como paga"}
                  </DropdownMenuItem>
                )}
                {canCreate && (
                  <DropdownMenuItem onClick={() => setEditDialog({ open: true, entity: { ...row.original, id: "", period: currentPeriod(), paidAt: null, dueDate: null, receiptName: null } })}>
                    <Copy className="h-4 w-4 mr-2" /> Duplicar
                  </DropdownMenuItem>
                )}
                {canApprove && row.original.approval ? (
                <>
                  {row.original.approval !== "APPROVED" && (
                    <DropdownMenuItem onClick={() => decide(row.original.id, true)}>Aprovar</DropdownMenuItem>
                  )}
                  {row.original.approval !== "REJECTED" && (
                    <DropdownMenuItem onClick={() => decide(row.original.id, false)}>Recusar</DropdownMenuItem>
                  )}
                </>
              ) : null}
              </>
            }
          />
        ),
      })
    }
    return cols
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `decide` only closes over stable functions
  }, [canUpdate, canDelete, canApprove, setEditDialog, setDeleteDialog])

  const [clientId, projectId, dueDate, paidAt, notes] = useWatch({ control: form.control, name: ["clientId", "projectId", "dueDate", "paidAt", "notes"] })

  const select = (key: "category" | "client" | "payment", label: string, options: { value: string; label: string }[]) => {
    const items = [{ value: ALL, label: "Todos" }, ...options]
    return (
      <Field>
        <FieldLabel>{label}</FieldLabel>
        <Select items={items} value={filters[key] || ALL} onValueChange={(v) => setFilter(key, !v || v === ALL ? "" : v)}>
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Todos" />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    )
  }

  const filterPanel = (
    <DataTableFilterPanel
      onApply={() => pushParams({ ...filters, page: 1 })}
      onClear={() => {
        const empty = { category: "", client: "", payment: "", period: "" }
        setFilters(empty)
        pushParams({ ...empty, page: 1 })
      }}
    >
      {select("category", "Categoria", categories.map((c) => ({ value: c, label: c })))}
      {select("client", "Cliente", [{ value: "none", label: "Despesa geral" }, ...clients.map((c) => ({ value: c.id, label: c.name }))])}
      {select("payment", "Pagamento", [{ value: "open", label: "Em aberto" }, { value: "paid", label: "Paga" }])}
      <Field>
        <FieldLabel htmlFor="filter-period">Mês de competência</FieldLabel>
        <Input id="filter-period" type="month" value={filters.period} onChange={(e) => setFilter("period", e.target.value)} />
      </Field>
    </DataTableFilterPanel>
  )

  const newDialog = (
    <Dialog
      open={editDialog.open}
      onOpenChange={(open) => {
        setEditDialog({ open, entity: open ? editDialog.entity : undefined })
        if (!open) {
          form.reset()
          setReceipt(null)
        }
      }}
    >
      <Button variant="outline" onClick={launchRecurring} disabled={launching}>
        <Repeat className="h-4 w-4 mr-2" /> Lançar recorrentes do mês
      </Button>
      <DialogTrigger render={<Button><Plus className="h-4 w-4 mr-2" /> Nova Despesa</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editDialog.entity?.id ? "Editar Despesa" : "Nova Despesa"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <DialogBody className="space-y-5">
            <FormSection title="Lançamento">
              <Field>
                <FieldLabel htmlFor="category">Categoria</FieldLabel>
                <Controller
                  control={form.control}
                  name="category"
                  render={({ field }) => (
                    <FreeAutocomplete id="category" options={categories} maxLength={60} value={field.value} onValueChange={field.onChange} aria-invalid={!!form.formState.errors.category} />
                  )}
                />
                <FieldError errors={[form.formState.errors.category]} />
              </Field>
              <Field>
                <FieldLabel htmlFor="supplier">Fornecedor</FieldLabel>
                <Controller
                  control={form.control}
                  name="supplier"
                  render={({ field }) => (
                    <FreeAutocomplete id="supplier" options={suggestions.suppliers} maxLength={120} value={field.value ?? ""} onValueChange={field.onChange} />
                  )}
                />
                <FieldError errors={[form.formState.errors.supplier]} />
              </Field>
              <Field className="md:col-span-2">
                <FieldLabel htmlFor="description">Descrição</FieldLabel>
                <Controller
                  control={form.control}
                  name="description"
                  render={({ field }) => (
                    <FreeAutocomplete id="description" options={suggestions.descriptions} maxLength={200} value={field.value} onValueChange={field.onChange} aria-invalid={!!form.formState.errors.description} />
                  )}
                />
                <FieldError errors={[form.formState.errors.description]} />
              </Field>
              <Field>
                <FieldLabel htmlFor="amount">Valor (R$)</FieldLabel>
                <Controller
                  control={form.control}
                  name="amount"
                  render={({ field }) => (
                    <Input
                      id="amount"
                      inputMode="decimal"
                      value={field.value ? formatDecimal(String(Math.round(field.value * 100))) : ""}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, "")
                        field.onChange(digits ? Number(digits) / 100 : 0)
                      }}
                      placeholder="0,00"
                      aria-invalid={!!form.formState.errors.amount}
                    />
                  )}
                />
                <FieldError errors={[form.formState.errors.amount]} />
              </Field>
              <Field>
                <FieldLabel htmlFor="period">Mês de competência</FieldLabel>
                <Input id="period" type="month" {...form.register("period")} aria-invalid={!!form.formState.errors.period} />
                <FieldError errors={[form.formState.errors.period]} />
              </Field>
            </FormSection>

            <FormSection title="Vínculo">
              <Field>
                <FieldLabel htmlFor="clientId">Cliente</FieldLabel>
                <ClientSelect
                  id="clientId"
                  searchable
                  clients={clients}
                  emptyLabel="Despesa geral (sem cliente)"
                  value={clientId ?? ""}
                  onValueChange={(v) => form.setValue("clientId", v || null, { shouldValidate: true, shouldDirty: true })}
                />
                <FieldError errors={[form.formState.errors.clientId]} />
              </Field>
              <Field>
                <FieldLabel htmlFor="projectId">Projeto</FieldLabel>
                <AsyncAutocomplete
                  id="projectId"
                  entity="projects"
                  value={projectId ?? null}
                  onValueChange={(v) => form.setValue("projectId", v || null, { shouldDirty: true })}
                />
              </Field>
            </FormSection>

            <FormSection title="Pagamento">
              <Field>
                <FieldLabel htmlFor="dueDate">Vencimento</FieldLabel>
                <Input id="dueDate" type="date" value={dueDate ?? ""} onChange={(e) => form.setValue("dueDate", e.target.value || null, { shouldValidate: true, shouldDirty: true })} />
                <FieldError errors={[form.formState.errors.dueDate]} />
              </Field>
              <Field>
                <FieldLabel htmlFor="paidAt">Pago em</FieldLabel>
                <Input id="paidAt" type="date" value={paidAt ?? ""} onChange={(e) => form.setValue("paidAt", e.target.value || null, { shouldValidate: true, shouldDirty: true })} />
                <FieldError errors={[form.formState.errors.paidAt]} />
              </Field>
            </FormSection>

            <FormSection title="Detalhes">
              <Field className="md:col-span-2">
                <FieldLabel htmlFor="receipt">Comprovante</FieldLabel>
                <Input id="receipt" type="file" accept={ATTACHMENT_EXTENSIONS.map((e) => `.${e}`).join(",")} onChange={(e) => setReceipt(e.target.files?.[0] ?? null)} />
                {editDialog.entity?.receiptName && <p className="text-xs text-muted-foreground">Atual: {editDialog.entity.receiptName}. Escolher outro substitui.</p>}
              </Field>
              <Field className="md:col-span-2">
                <FieldLabel htmlFor="notes">Observações</FieldLabel>
                <Textarea id="notes" rows={3} maxLength={2000} value={notes ?? ""} onChange={(e) => form.setValue("notes", e.target.value || null, { shouldDirty: true })} />
              </Field>
              {(
                [
                  ["reimbursable", "Reembolsável"],
                  ["recurring", "Repete todo mês"],
                ] as const
              ).map(([name, label]) => (
                <Controller
                  key={name}
                  control={form.control}
                  name={name}
                  render={({ field }) => (
                    <label htmlFor={name} className="flex cursor-pointer items-center gap-2 text-sm">
                      <Switch id={name} checked={!!field.value} onCheckedChange={field.onChange} /> {label}
                    </label>
                  )}
                />
              ))}
            </FormSection>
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

  return (
    <>
      <dl className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        {(
          [
            ["Total filtrado", summary.total],
            ["Em aberto", summary.open],
            ["Reembolsável", summary.reimbursable],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="rounded-xl border p-4">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums">{brl(value)}</dd>
          </div>
        ))}
      </dl>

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
        searchPlaceholder="Buscar por descrição, categoria ou fornecedor..."
        filterPanel={filterPanel}
        onSearch={(v) => pushParams({ search: v || undefined, page: 1 })}
        toolbarActions={canCreate ? newDialog : undefined}
        sort={sort}
        onSortChange={onSortChange}
        sortableColumns={SORTABLE_COLUMNS}
        bulkDelete={
          !canDelete
            ? undefined
            : { getId: (row) => row.id, getRowLabel: (row) => row.description, action: bulkDeleteExpenses, onSuccess: () => refresh() }
        }
      />

      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ open, id: deleteDialog.id })}
        title="Excluir Despesa"
        description="Tem certeza que deseja excluir esta despesa? Ela deixa de entrar nos cálculos do dashboard financeiro."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => deleteDialog.id && handleDelete(deleteDialog.id)}
      />
    </>
  )
}

function FormSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{children}</div>
    </section>
  )
}
