"use client"

import { useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { useForm, Controller, type Resolver } from "react-hook-form"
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
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Plus, Loader2, Paperclip, Repeat } from "lucide-react"
import { ATTACHMENT_EXTENSIONS } from "@/lib/demand-attachments"
import { createExpense, updateExpense, deleteExpense, bulkDeleteExpenses, launchRecurringExpenses, setExpenseApproval } from "@/actions/expenses"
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
  /** Categories already used — suggested while typing. */
  categories: string[]
}

const APPROVAL_LABELS: Record<string, string> = { PENDING: "Aguarda aprovação", APPROVED: "Aprovada", REJECTED: "Recusada" }

const SORTABLE_COLUMNS = ["period", "category", "description", "amount"]

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

/** "2026-12" → "12/2026". */
function formatPeriod(period: string) {
  const [year, month] = period.split("-")
  return `${month}/${year}`
}

function currentPeriod() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
}

export function ExpenseTable({ data, meta, clients, categories }: ExpenseTableProps) {
  const { deleteDialog, setDeleteDialog, editDialog, setEditDialog, pushParams, handleDelete, sort, onSortChange, refresh, isPending, optimisticRows } =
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

  const emptyValues: CreateExpenseInput = { category: "", description: "", amount: 0, period: currentPeriod(), clientId: null, projectId: null, reimbursable: false, recurring: false }
  const form = useForm<CreateExpenseInput>({
    mode: "onChange",
    resolver: zodResolver(createExpenseSchema) as Resolver<CreateExpenseInput>,
    values: editDialog.entity
      ? {
          category: editDialog.entity.category,
          description: editDialog.entity.description,
          amount: editDialog.entity.amount,
          period: editDialog.entity.period,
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
    formData.append("clientId", values.clientId ?? "")
    formData.append("projectId", values.projectId ?? "")
    formData.append("reimbursable", String(!!values.reimbursable))
    formData.append("recurring", String(!!values.recurring))
    if (receipt) formData.append("receipt", receipt)

    const result = editDialog.entity ? await updateExpense(editDialog.entity.id, formData) : await createExpense(formData)

    if (result.success) {
      toast.success(editDialog.entity ? "Despesa atualizada" : "Despesa criada")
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
              canApprove && row.original.approval ? (
                <>
                  {row.original.approval !== "APPROVED" && (
                    <DropdownMenuItem onClick={() => decide(row.original.id, true)}>Aprovar</DropdownMenuItem>
                  )}
                  {row.original.approval !== "REJECTED" && (
                    <DropdownMenuItem onClick={() => decide(row.original.id, false)}>Recusar</DropdownMenuItem>
                  )}
                </>
              ) : undefined
            }
          />
        ),
      })
    }
    return cols
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `decide` only closes over stable functions
  }, [canUpdate, canDelete, canApprove, setEditDialog, setDeleteDialog])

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
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{editDialog.entity ? "Editar Despesa" : "Nova Despesa"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <DialogBody>
            <Field>
              <FieldLabel htmlFor="category">Categoria</FieldLabel>
              <Input id="category" list="expense-categories" {...form.register("category")} aria-invalid={!!form.formState.errors.category} />
              <datalist id="expense-categories">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
              <FieldError errors={[form.formState.errors.category]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="description">Descrição</FieldLabel>
              <Input id="description" {...form.register("description")} aria-invalid={!!form.formState.errors.description} />
              <FieldError errors={[form.formState.errors.description]} />
            </Field>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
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
            </div>
            <Field>
              <FieldLabel htmlFor="clientId">Cliente</FieldLabel>
              <ClientSelect
                id="clientId"
                searchable
                clients={clients}
                emptyLabel="Despesa geral (sem cliente)"
                value={form.watch("clientId") ?? ""}
                onValueChange={(v) => form.setValue("clientId", v || null, { shouldValidate: true, shouldDirty: true })}
              />
              <FieldError errors={[form.formState.errors.clientId]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="receipt">Comprovante</FieldLabel>
              <Input id="receipt" type="file" accept={ATTACHMENT_EXTENSIONS.map((e) => `.${e}`).join(",")} onChange={(e) => setReceipt(e.target.files?.[0] ?? null)} />
              {editDialog.entity?.receiptName && <p className="text-xs text-muted-foreground">Atual: {editDialog.entity.receiptName}. Escolher outro substitui.</p>}
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4" {...form.register("reimbursable")} /> Reembolsável
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4" {...form.register("recurring")} /> Repete todo mês
            </label>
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
      <PageHeader title="Despesas" description="Despesas operacionais usadas no ROI e na margem do dashboard financeiro" />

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
        searchPlaceholder="Buscar por descrição ou categoria..."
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
