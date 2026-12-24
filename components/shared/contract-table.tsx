"use client"

import { useMemo, useState, useCallback } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { useForm, Controller, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { DataTable } from "@/components/shared/data-table"
import { DataTableFilterPanel } from "@/components/shared/data-table-filter-panel"
import { PageHeader } from "@/components/shared/page-header"
import { renewalPeriod } from "@/lib/contract-renewal"
import { ContractClosingDialog } from "@/components/shared/contract-closing-dialog"
import { PeriodSelect } from "@/components/shared/period-select"
import { usePeriodFilter } from "@/hooks/use-period-filter"
import type { Period } from "@/lib/period"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { EntityActionsCell } from "@/components/shared/entity-actions-cell"
import { createSelectColumn } from "@/components/shared/select-column"
import { DateCell } from "@/components/shared/date-cell"
import { WithTooltip } from "@/components/shared/with-tooltip"
import { ClientSelect } from "@/components/shared/client-select"
import { ColorBadge } from "@/components/shared/color-badge"
import { ContractUsageBar } from "@/components/shared/contract-usage-bar"
import { ContractExtraHoursDialog } from "@/components/shared/contract-extra-hours-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { MultiSelect } from "@/components/ui/multi-select"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { Field, FieldLabel, FieldError, FieldDescription } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { DatePicker } from "@/components/ui/date-picker"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Plus, Loader2, TriangleAlert, Send, Clock, RefreshCw } from "lucide-react"
import {
  deleteContract,
  createContract,
  updateContract,
  bulkDeleteContracts,
  resendContractUsageNotification,
} from "@/actions/contracts"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { createContractSchema, updateContractSchema, type CreateContractInput } from "@/schemas/contract.schema"
import { formatDecimal } from "@/lib/masks"
import { formatHours, CONTRACT_TYPE_LABELS, type UsageLevel } from "@/lib/contract-usage"
import { PendingIcon } from "@/components/shared/pending-icon"
import { formatCurrency, formatDateOnly, toDateInputValue } from "@/utils/format"
import { toast } from "@/lib/toast"
import { useCrudTable } from "@/hooks/use-crud-table"
import { useHasPermission } from "@/hooks/use-permissions"
import type { Client, Analyst } from "@/generated/prisma/client"
import type { PaginationMeta } from "@/types/common"

type ContractRow = {
  id: string
  contractedHours: number
  monthlyValue: number | null
  excessHourValue: number | null
  startDate: string | Date
  endDate: string | Date | null
  status: string
  type: "COMMIT" | "CLOSED_SCOPE" | null
  notifyClient: boolean
  notes: string | null
  client: { id: string; name: string; color: string; email: string | null }
  contractAnalysts: {
    analyst: Pick<Analyst, "id" | "name" | "color" | "hourlyRate" | "excessHourlyRate">
    /** Contract's full allowance (contracted + this month's extra hours) at this analyst's rate,
     *  plus their prorated share of the contract's real excess hours (when they have an excess
     *  rate parameterized) — NOT based on how much they actually worked. */
    value: { normal: number; excess: number; total: number }
  }[]
  /** This contract's extra hours launched for the month being viewed (added to that month only). */
  monthExtraHours: number
  /** Consumption (per client) of the month being viewed — null when the contract isn't in force that month. */
  usage: {
    usedHours: number
    demandHours?: number
    projectHours?: number
    contractedHours: number
    baseHours?: number
    extraHours?: number
    percent: number
    level: UsageLevel
    closedScope?: boolean
    since?: string | Date | null
  } | null
}

interface ContractTableProps {
  data: ContractRow[]
  meta: PaginationMeta
  clients: Client[]
  analysts: Analyst[]
  /** Month the "Consumo" column refers to (selected period's month, or the current month). */
  usageMonth: { year: number; month: number }
  usageMonthLabel: string
  period: Period | null
  years: number[]
  monthsByYear: Record<number, number[]>
}

const STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Ativo",
  SUSPENDED: "Suspenso",
  EXPIRED: "Expirado",
  CANCELLED: "Cancelado",
}

const STATUS_COLORS: Record<string, string> = {
  ACTIVE: "#22c55e",
  SUSPENDED: "#f97316",
  EXPIRED: "#6b7280",
  CANCELLED: "#ef4444",
}

const TYPE_OPTIONS = [
  { value: "COMMIT", description: "As horas são resetadas automaticamente a cada mês." },
  { value: "CLOSED_SCOPE", description: "Escopo de horas fechado, contado de forma contínua (não reseta a cada mês)." },
] as const
const PENDING_TYPE_HINT = "Contrato sem tipo. Ajuste o cadastro."

const SORTABLE_COLUMNS = ["type", "contractedHours", "monthlyValue", "usagePercent", "startDate", "endDate", "status"]

type ContractTab = "identificacao" | "vigencia" | "notificacoes" | "complementares"

/** Tab that holds each field — a failed submit opens the tab of the first invalid field. */
const CONTRACT_FIELD_TAB: Record<string, ContractTab> = {
  clientId: "identificacao",
  contractedHours: "identificacao",
  status: "identificacao",
  type: "identificacao",
  startDate: "vigencia",
  endDate: "vigencia",
  notifyClient: "notificacoes",
  notes: "complementares",
  analystIds: "identificacao",
}

export function ContractTable({
  data,
  meta,
  clients,
  analysts,
  usageMonth,
  usageMonthLabel,
  period: initialPeriod,
  years,
  monthsByYear,
}: ContractTableProps) {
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
  } = useCrudTable<ContractRow>({
    deleteAction: deleteContract,
    deleteSuccessMessage: "Contrato excluído com sucesso",
    defaultSort: { field: "contractedHours", direction: "desc" },
  })
  const canCreate = useHasPermission("contracts", "create")
  const canUpdate = useHasPermission("contracts", "update")
  const canDelete = useHasPermission("contracts", "delete")
  const [loading, setLoading] = useState(false)
  const [tab, setTab] = useState<ContractTab>("identificacao")
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "")
  const [typeFilter, setTypeFilter] = useState(searchParams.get("type") || "")
  const [resendTarget, setResendTarget] = useState<ContractRow | null>(null)
  const [resending, setResending] = useState(false)
  const [extraHoursTarget, setExtraHoursTarget] = useState<ContractRow | null>(null)
  const { period, setPeriod, isPending: isPeriodPending } = usePeriodFilter(initialPeriod)

  async function handleResend() {
    if (!resendTarget) return
    setResending(true)
    const result = await resendContractUsageNotification(resendTarget.id, usageMonth)
    setResending(false)
    setResendTarget(null)
    if (result.success) toast.success(result.message)
    else toast.error(result.error)
  }

  // Opened from inside a client (?client=<id>): the new-contract form starts with that client.
  const clientFromUrl = searchParams.get("client")
  const presetClientId = clientFromUrl && clients.some((c) => c.id === clientFromUrl) ? clientFromUrl : ""

  // "Renovar": the new-contract form starts from the one that is ending.
  const [renewal, setRenewal] = useState<CreateContractInput | null>(null)
  const startRenewal = useCallback(
    (contract: ContractRow) => {
      const period = renewalPeriod(toDateInputValue(contract.startDate), toDateInputValue(contract.endDate!))
      const before = contract.monthlyValue == null ? "" : `, valor anterior ${formatCurrency(contract.monthlyValue)}`
      setRenewal({
        clientId: contract.client.id,
        contractedHours: contract.contractedHours,
        monthlyValue: contract.monthlyValue ?? undefined,
        excessHourValue: contract.excessHourValue ?? undefined,
        ...period,
        status: "ACTIVE",
        type: contract.type ?? ("" as CreateContractInput["type"]),
        notifyClient: contract.notifyClient,
        notes: `Renovação do contrato de ${formatDateOnly(contract.startDate)} a ${formatDateOnly(contract.endDate!)}${before}.`,
        analystIds: contract.contractAnalysts.map((ca) => ca.analyst.id),
      })
      setEditDialog({ open: true })
    },
    [setEditDialog]
  )
  const form = useForm<CreateContractInput>({
    mode: "onChange",
    resolver: zodResolver(editDialog.entity ? updateContractSchema : createContractSchema) as Resolver<CreateContractInput>,
    values: !editDialog.entity && renewal
      ? renewal
      : editDialog.entity
      ? {
          clientId: editDialog.entity.client.id,
          contractedHours: editDialog.entity.contractedHours,
          monthlyValue: editDialog.entity.monthlyValue ?? undefined,
          excessHourValue: editDialog.entity.excessHourValue ?? undefined,
          startDate: toDateInputValue(editDialog.entity.startDate),
          endDate: editDialog.entity.endDate ? toDateInputValue(editDialog.entity.endDate) : "",
          status: editDialog.entity.status as CreateContractInput["status"],
          type: editDialog.entity.type ?? ("" as CreateContractInput["type"]),
          notifyClient: editDialog.entity.notifyClient,
          notes: editDialog.entity.notes || "",
          analystIds: editDialog.entity.contractAnalysts.map((ca) => ca.analyst.id),
        }
      : {
          clientId: presetClientId,
          contractedHours: 40,
          monthlyValue: undefined,
          excessHourValue: undefined,
          startDate: new Date().toISOString().slice(0, 10),
          endDate: "",
          status: "ACTIVE",
          type: "" as CreateContractInput["type"],
          notifyClient: false,
          notes: "",
          analystIds: [],
        },
  })

  const selectedAnalysts = analysts.filter((a) => (form.watch("analystIds") || []).includes(a.id))

  const selectedType = TYPE_OPTIONS.find((o) => o.value === form.watch("type"))
  const closedScopeForm = selectedType?.value === "CLOSED_SCOPE"
  const editingWithoutType = !!editDialog.entity && !editDialog.entity.type

  const selectedClient = clients.find((c) => c.id === form.watch("clientId"))

  async function onSubmit(data: CreateContractInput) {
    setLoading(true)
    const formData = new FormData()
    Object.entries(data).forEach(([key, value]) => {
      if (Array.isArray(value)) value.forEach((v) => formData.append(key, v))
      else if (value !== undefined) formData.append(key, String(value))
    })
    formData.set("excessHourValue", data.excessHourValue ? String(data.excessHourValue) : "")

    const result = editDialog.entity
      ? await updateContract(editDialog.entity.id, formData)
      : await createContract(formData)

    if (result.success) {
      toast.success(editDialog.entity ? "Contrato atualizado" : "Contrato criado")
      form.reset()
      setRenewal(null)
      setEditDialog({ open: false })
      refresh()
    } else {
      toast.error(result.error || "Erro ao salvar")
    }
    setLoading(false)
  }

  function handleCancel() {
    form.reset()
    setRenewal(null)
    setTab("identificacao")
    setEditDialog({ open: false })
  }

  const columns: ColumnDef<ContractRow>[] = useMemo(() => {
    const columns: ColumnDef<ContractRow>[] = [
    createSelectColumn<ContractRow>(),
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => {
        const status = row.getValue("status") as string
        return <ColorBadge label={STATUS_LABELS[status] || status} color={STATUS_COLORS[status] || "#6b7280"} />
      },
    },
    {
      id: "client",
      header: "Cliente",
      cell: ({ row }) => (
        <ColorBadge label={row.original.client.name} color={row.original.client.color} solid />
      ),
    },
    {
      accessorKey: "type",
      header: "Tipo",
      meta: { minWidth: 150 },
      cell: ({ row }) =>
        row.original.type ? (
          <span className="whitespace-nowrap">{CONTRACT_TYPE_LABELS[row.original.type]}</span>
        ) : (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-muted-foreground">
            <PendingIcon hint={PENDING_TYPE_HINT} /> Não informado
          </span>
        ),
    },
    {
      id: "analysts",
      header: "Analistas",
      meta: { minWidth: 170 },
      cell: ({ row }) => {
        const contractAnalysts = row.original.contractAnalysts
        if (!contractAnalysts.length) return <span className="text-muted-foreground">-</span>
        return (
          <div className="flex flex-col items-start gap-1 py-1">
            {contractAnalysts.map(({ analyst }) => (
              // Hourly rates live in the tooltip, so the column stays compact on any screen.
              <WithTooltip
                key={analyst.id}
                label={
                  <div className="space-y-0.5 tabular-nums">
                    <p>Valor hora: {formatCurrency(analyst.hourlyRate ?? 0)}</p>
                    {analyst.excessHourlyRate != null && <p>Hora excedente: {formatCurrency(analyst.excessHourlyRate)}</p>}
                  </div>
                }
              >
                <span className="inline-flex cursor-default">
                  <ColorBadge label={analyst.name} color={analyst.color} />
                </span>
              </WithTooltip>
            ))}
          </div>
        )
      },
    },
    {
      id: "analystsValue",
      header: "Custo (analistas)",
      meta: { minWidth: 170 },
      cell: ({ row }) => {
        const contractAnalysts = row.original.contractAnalysts
        if (!contractAnalysts.length) return <span className="text-muted-foreground">-</span>
        return (
          <div className="flex flex-col gap-1">
            {contractAnalysts.map(({ analyst, value }) => (
              <div key={analyst.id} className="text-xs">
                {value.excess > 0 ? (
                  // The total already includes the excess, so the three are labelled instead of "x + y".
                  <dl className="grid grid-cols-[auto_auto] justify-start gap-x-2 tabular-nums">
                    <dt className="text-muted-foreground">Base</dt>
                    <dd>{formatCurrency(value.normal)}</dd>
                    <dt className="text-muted-foreground">Excedente</dt>
                    <dd>{formatCurrency(value.excess)}</dd>
                    <dt className="font-medium">Total</dt>
                    <dd className="font-medium">{formatCurrency(value.total)}</dd>
                  </dl>
                ) : (
                  <span className="font-medium tabular-nums">{formatCurrency(value.total)}</span>
                )}
              </div>
            ))}
          </div>
        )
      },
    },
    {
      accessorKey: "contractedHours",
      header: "Horas Contratadas",
      meta: { minWidth: 150 },
      cell: ({ row }) => {
        const base = formatHours(row.getValue("contractedHours") as number)
        const extra = row.original.monthExtraHours
        if (!extra) return <span className="tabular-nums">{base}</span>
        // Written out, not in a tooltip: touch screens have no hover.
        return (
          <div className="tabular-nums">
            <p>{base}</p>
            <p className="whitespace-nowrap text-xs text-muted-foreground">
              + {formatHours(extra)} extras em {usageMonthLabel}
            </p>
            <p className="whitespace-nowrap text-xs font-medium">Total: {formatHours((row.getValue("contractedHours") as number) + extra)}</p>
          </div>
        )
      },
    },
    {
      accessorKey: "monthlyValue",
      header: "Valor mensal",
      meta: { minWidth: 130 },
      cell: ({ row }) =>
        row.original.monthlyValue == null ? (
          <span className="text-muted-foreground">Não cadastrado</span>
        ) : (
          <span className="tabular-nums">{formatCurrency(row.original.monthlyValue)}</span>
        ),
    },
    {
      id: "usagePercent",
      header: "Consumo atual",
      // Fits the usage bar without clipping.
      meta: { minWidth: 170 },
      cell: ({ row }) => {
        const usage = row.original.usage
        if (!usage) return <span className="text-muted-foreground">-</span>
        return <ContractUsageBar {...usage} monthLabel={usageMonthLabel} hidePercent />
      },
    },
    {
      accessorKey: "startDate",
      header: "Início",
      cell: ({ row }) => {
        const startDate = row.getValue("startDate") as string
        return <DateCell date={startDate} timeZone="UTC">{formatDateOnly(startDate)}</DateCell>
      },
    },
    {
      accessorKey: "endDate",
      header: "Término",
      cell: ({ row }) => {
        const endDate = row.getValue("endDate") as string | Date | null
        if (!endDate) return "-"
        return <DateCell date={endDate} timeZone="UTC">{formatDateOnly(endDate)}</DateCell>
      },
    },
  ]

  const actionsColumn: ColumnDef<ContractRow> = {
    id: "actions",
    cell: ({ row }) => (
      <EntityActionsCell
        onEdit={canUpdate ? () => setEditDialog({ open: true, entity: row.original }) : undefined}
        onDelete={canDelete ? () => setDeleteDialog({ open: true, id: row.original.id }) : undefined}
        extraItems={
          canUpdate ? (
            <>
              {canCreate && row.original.endDate && (
                <DropdownMenuItem onClick={() => startRenewal(row.original)}>
                  <RefreshCw className="mr-2 h-4 w-4" /> Renovar
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => setExtraHoursTarget(row.original)}>
                <Clock className="mr-2 h-4 w-4" /> {row.original.type === "CLOSED_SCOPE" ? "Horas adicionais" : "Horas extras do mês"}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setResendTarget(row.original)}>
                <Send className="mr-2 h-4 w-4" /> Reenviar notificação de consumo
              </DropdownMenuItem>
            </>
          ) : undefined
        }
      />
    ),
  }
    if (canUpdate || canDelete) columns.push(actionsColumn)
    return columns
  }, [canCreate, canUpdate, canDelete, setEditDialog, setDeleteDialog, setResendTarget, setExtraHoursTarget, usageMonthLabel, startRenewal])

  const newDialog = (
    <Dialog
      open={editDialog.open}
      onOpenChange={(open) => {
        setEditDialog({ open, entity: open ? editDialog.entity : undefined })
        if (!open) {
          setRenewal(null)
          form.reset()
          setTab("identificacao")
        }
      }}
    >
      <DialogTrigger render={<Button><Plus className="h-4 w-4 mr-2" /> Novo Contrato</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editDialog.entity ? "Editar Contrato" : "Novo Contrato"}</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={form.handleSubmit(onSubmit, (errors) => {
            const first = Object.keys(errors)[0]
            if (first) setTab(CONTRACT_FIELD_TAB[first] ?? "identificacao")
          })}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
        <DialogBody>
          <Tabs value={tab} onValueChange={(v) => setTab(v as ContractTab)}>
            <TabsList className="w-full">
              <TabsTrigger value="identificacao" className="flex-1">
                {editingWithoutType && <PendingIcon hint="Existem configurações pendentes nesta aba." />}
                Identificação
              </TabsTrigger>
              <TabsTrigger value="vigencia" className="flex-1">Vigência</TabsTrigger>
              <TabsTrigger value="notificacoes" className="flex-1">Notificações</TabsTrigger>
              <TabsTrigger value="complementares" className="flex-1">Info. Complementares</TabsTrigger>
            </TabsList>
            <TabsContent value="identificacao" className="mt-4 space-y-4">
              <Field>
                <FieldLabel htmlFor="clientId">Cliente</FieldLabel>
                <ClientSelect
                  id="clientId"
                  searchable
                  clients={clients}
                  value={form.watch("clientId")}
                  onValueChange={(v) => form.setValue("clientId", v, { shouldValidate: true })}
                  invalid={!!form.formState.errors.clientId}
                />
                <FieldError errors={[form.formState.errors.clientId]} />
              </Field>
              <Field>
                <FieldLabel htmlFor="type">Tipo do contrato</FieldLabel>
                <Select
                  items={TYPE_OPTIONS.map((o) => ({ value: o.value, label: CONTRACT_TYPE_LABELS[o.value] }))}
                  value={form.watch("type") || ""}
                  onValueChange={(v) => form.setValue("type", v as CreateContractInput["type"], { shouldValidate: true })}
                >
                  <SelectTrigger id="type" className="w-full" aria-invalid={!!form.formState.errors.type}>
                    <SelectValue placeholder="Selecione o tipo" />
                  </SelectTrigger>
                  <SelectContent>
                    {TYPE_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {CONTRACT_TYPE_LABELS[o.value]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selectedType && <FieldDescription>{selectedType.description}</FieldDescription>}
                <FieldError errors={[form.formState.errors.type]} />
              </Field>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="contractedHours">{closedScopeForm ? "Horas do escopo" : "Horas Contratadas"}</FieldLabel>
                  <Controller
                    control={form.control}
                    name="contractedHours"
                    render={({ field }) => (
                      <Input
                        id="contractedHours"
                        inputMode="decimal"
                        value={formatDecimal(String(Math.round((field.value || 0) * 100)))}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, "")
                          field.onChange(digits ? Number(digits) / 100 : 0)
                        }}
                        placeholder="0,00"
                        aria-invalid={!!form.formState.errors.contractedHours}
                      />
                    )}
                  />
                  <FieldError errors={[form.formState.errors.contractedHours]} />
                </Field>
                <Field>
                  <FieldLabel
                    htmlFor="monthlyValue"
                    hint="Quanto o cliente paga por mês por este contrato (R$). Base da receita, margem e ROI no dashboard financeiro."
                  >
                    Valor mensal (R$)
                  </FieldLabel>
                  <Controller
                    control={form.control}
                    name="monthlyValue"
                    render={({ field }) => (
                      <Input
                        id="monthlyValue"
                        inputMode="decimal"
                        value={field.value == null ? "" : formatDecimal(String(Math.round(field.value * 100)))}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, "")
                          field.onChange(digits ? Number(digits) / 100 : undefined)
                        }}
                        placeholder="0,00"
                        aria-invalid={!!form.formState.errors.monthlyValue}
                      />
                    )}
                  />
                  <FieldError errors={[form.formState.errors.monthlyValue]} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="excessHourValue" hint="Cobrado por hora além das contratadas, no fechamento do mês.">
                    Valor da hora excedente (R$)
                  </FieldLabel>
                  <Controller
                    control={form.control}
                    name="excessHourValue"
                    render={({ field }) => (
                      <Input
                        id="excessHourValue"
                        inputMode="decimal"
                        value={field.value == null ? "" : formatDecimal(String(Math.round(field.value * 100)))}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, "")
                          field.onChange(digits ? Number(digits) / 100 : undefined)
                        }}
                        placeholder="0,00"
                        aria-invalid={!!form.formState.errors.excessHourValue}
                      />
                    )}
                  />
                  <FieldError errors={[form.formState.errors.excessHourValue]} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="status">Status</FieldLabel>
                  <Select
                    items={Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))}
                    value={form.watch("status") || "ACTIVE"}
                    onValueChange={(v) => form.setValue("status", v as CreateContractInput["status"] || "ACTIVE")}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue>
                        {(value: string) =>
                          value ? <ColorBadge label={STATUS_LABELS[value]} color={STATUS_COLORS[value]} /> : "Selecione"
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(STATUS_LABELS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          <ColorBadge label={label} color={STATUS_COLORS[value]} />
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor="analystIds">Analistas</FieldLabel>
                <MultiSelect
                  items={analysts.map((a) => ({ value: a.id, label: a.name, color: a.color }))}
                  value={form.watch("analystIds") || []}
                  onValueChange={(v) => form.setValue("analystIds", v, { shouldValidate: true })}
                  placeholder="Selecione os analistas"
                  searchPlaceholder="Buscar analista..."
                  emptyText="Nenhum analista encontrado."
                />
                <FieldError errors={[form.formState.errors.analystIds]} />
              </Field>
              {selectedAnalysts.length > 0 && (
                <div className="space-y-1 rounded-xl border p-3 text-sm">
                  <p className="text-xs text-muted-foreground">Valor/hora dos analistas selecionados (informativo):</p>
                  {selectedAnalysts.map((a) => (
                    <div key={a.id} className="flex items-center justify-between gap-2">
                      <ColorBadge label={a.name} color={a.color} />
                      <span className="text-muted-foreground">
                        Normal: {formatCurrency(a.hourlyRate ?? 0)} · Excedente: {formatCurrency(a.excessHourlyRate ?? 0)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>
            <TabsContent value="vigencia" className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="startDate">Início</FieldLabel>
                  <DatePicker
                    id="startDate"
                    value={form.watch("startDate") || ""}
                    onValueChange={(v) => form.setValue("startDate", v, { shouldValidate: true })}
                    aria-invalid={!!form.formState.errors.startDate}
                  />
                  <FieldError errors={[form.formState.errors.startDate]} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="endDate">Término (opcional)</FieldLabel>
                  <DatePicker
                    id="endDate"
                    value={form.watch("endDate") || ""}
                    onValueChange={(v) => {
                      form.setValue("endDate", v)
                      // Sem data de término não há como estar expirado: volta para ativo.
                      if (!v && form.getValues("status") === "EXPIRED") form.setValue("status", "ACTIVE")
                    }}
                    aria-invalid={!!form.formState.errors.endDate}
                  />
                  <FieldError errors={[form.formState.errors.endDate]} />
                </Field>
              </div>
            </TabsContent>
            <TabsContent value="notificacoes" className="mt-4 space-y-4">
              <Field orientation="horizontal">
                <Switch
                  id="notifyClient"
                  checked={!!form.watch("notifyClient")}
                  onCheckedChange={(checked) => form.setValue("notifyClient", checked)}
                />
                <div className="flex flex-col gap-1">
                  <FieldLabel htmlFor="notifyClient">Notificar cliente por e-mail</FieldLabel>
                  <FieldDescription>
                    Envia ao cliente os alertas de consumo (80%, 85%, 90%, 95% e 100% das horas do mês), com o e-mail de alertas em cópia.
                  </FieldDescription>
                  {form.watch("notifyClient") && selectedClient && !selectedClient.email && (
                    <p className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
                      <TriangleAlert className="h-3.5 w-3.5" />
                      Este cliente não tem e-mail cadastrado — o alerta irá apenas para o e-mail de alertas.
                    </p>
                  )}
                </div>
              </Field>
            </TabsContent>
            <TabsContent value="complementares" className="mt-4 space-y-4">
              <Field>
                <FieldLabel htmlFor="notes">Observações</FieldLabel>
                <Textarea id="notes" {...form.register("notes")} placeholder="Observações (opcional)" aria-invalid={!!form.formState.errors.notes} />
                <FieldError errors={[form.formState.errors.notes]} />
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
      onApply={() => pushParams({ status: statusFilter || undefined, type: typeFilter || undefined, page: 1 })}
      onClear={() => {
        setStatusFilter("")
        setTypeFilter("")
        pushParams({ status: undefined, type: undefined, page: 1 })
      }}
    >
      <Field>
        <FieldLabel>Status</FieldLabel>
        <Select
          items={[{ value: "all", label: "Todos" }, ...Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))]}
          value={statusFilter || "all"}
          onValueChange={(v) => setStatusFilter(v === "all" || !v ? "" : v)}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Todos">
              {(value: string) =>
                value && value !== "all" ? (
                  <ColorBadge label={STATUS_LABELS[value]} color={STATUS_COLORS[value]} />
                ) : (
                  "Todos"
                )
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            {Object.entries(STATUS_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                <ColorBadge label={label} color={STATUS_COLORS[value]} />
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field>
        <FieldLabel>Tipo</FieldLabel>
        <Select
          items={[
            { value: "all", label: "Todos" },
            ...TYPE_OPTIONS.map((o) => ({ value: o.value, label: CONTRACT_TYPE_LABELS[o.value] })),
            { value: "NONE", label: "Não informado" },
          ]}
          value={typeFilter || "all"}
          onValueChange={(v) => setTypeFilter(v === "all" || !v ? "" : v)}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Todos" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            {TYPE_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {CONTRACT_TYPE_LABELS[o.value]}
              </SelectItem>
            ))}
            <SelectItem value="NONE">Não informado</SelectItem>
          </SelectContent>
        </Select>
      </Field>
    </DataTableFilterPanel>
  )

  return (
    <>
      <PageHeader title="Contratos" description="Gerenciar contratos de clientes">
        <PeriodSelect years={years} monthsByYear={monthsByYear} value={period} onChange={setPeriod} />
        <ContractClosingDialog month={usageMonth} monthLabel={usageMonthLabel} />
      </PageHeader>

      <DataTable
        refreshing={isPending || isPeriodPending}
        columns={columns}
        data={optimisticRows(data)}
        page={meta.page}
        pageSize={meta.pageSize}
        total={meta.total}
        pageCount={meta.totalPages}
        onPageChange={(p) => pushParams({ page: p })}
        onPageSizeChange={(ps) => pushParams({ pageSize: ps, page: 1 })}
        searchPlaceholder="Buscar por cliente..."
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
                getRowLabel: (row) => row.client.name,
                action: bulkDeleteContracts,
                confirmDescription: (count) => `Tem certeza que deseja excluir ${count} contrato(s) selecionado(s)? Esta ação não pode ser desfeita.`,
                onSuccess: () => refresh(),
              }
            : undefined
        }
      />

      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ open, id: deleteDialog.id })}
        title="Excluir Contrato"
        description="Tem certeza que deseja excluir este contrato? Esta ação não pode ser desfeita."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => deleteDialog.id && handleDelete(deleteDialog.id)}
      />

      <ContractExtraHoursDialog
        contract={extraHoursTarget ? (data.find((c) => c.id === extraHoursTarget.id) ?? extraHoursTarget) : null}
        month={usageMonth}
        monthLabel={usageMonthLabel}
        onOpenChange={(open) => !open && setExtraHoursTarget(null)}
        onChanged={refresh}
      />

      <ConfirmDialog
        open={!!resendTarget}
        onOpenChange={(open) => !open && !resending && setResendTarget(null)}
        title="Reenviar notificação de consumo"
        description={
          resendTarget
            ? `Enviar agora o e-mail de consumo de horas de ${usageMonthLabel} de ${resendTarget.client.name}${
                resendTarget.notifyClient && resendTarget.client.email
                  ? ` para ${resendTarget.client.email} (com o e-mail de alertas em cópia, quando configurado)`
                  : " para o e-mail de alertas de contrato"
              }?`
            : ""
        }
        confirmLabel="Reenviar"
        loading={resending}
        loadingLabel="Enviando…"
        onConfirm={handleResend}
      >
        {resendTarget?.usage ? (
          <ContractUsageBar {...resendTarget.usage} className="mt-2" />
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">Sem consumo registrado neste mês.</p>
        )}
      </ConfirmDialog>
    </>
  )
}
