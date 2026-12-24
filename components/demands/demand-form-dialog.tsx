"use client"

import { useEffect, useState } from "react"
import { useForm, Controller, type Resolver, type FieldErrors } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { toast } from "@/lib/toast"
import { Loader2, Maximize2, Minimize2 } from "lucide-react"
import { ClientSelect } from "@/components/shared/client-select"
import { ColorBadge } from "@/components/shared/color-badge"
import { WithTooltip } from "@/components/shared/with-tooltip"
import { MarkdownEditor } from "@/components/shared/markdown-editor"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Combobox } from "@/components/ui/combobox"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { MultiSelect } from "@/components/ui/multi-select"
import { branchesOfClient, type BranchLink, type BranchOption } from "@/lib/branches"
import { autoPickSingle, departmentsForClient, pruneSelection, requestersForDepartments } from "@/lib/demand-cascade"
import { DatePicker } from "@/components/ui/date-picker"
import { TimePicker } from "@/components/ui/time-picker"
import { createDemand, updateDemand, previewContractOverrun } from "@/actions/demands"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import {
  DemandRecurrenceFields,
  initialRecurrenceState,
  recurrenceError,
  RecurrenceExceedList,
  SeriesScopeChoice,
  type RecurrenceState,
  type UsageExceedView,
} from "@/components/demands/demand-recurrence-fields"
import type { SeriesScope } from "@/schemas/demand.schema"
import { listProjectTasksForDemand } from "@/actions/project-tasks"
import { createDemandSchema, updateDemandSchema, type CreateDemandInput } from "@/schemas/demand.schema"
import { addDays, daysBetween, MAX_DEMAND_MINUTES, scheduleMinutes, splitAtMonthEnd } from "@/lib/demand-schedule"
import { toDateInputValue } from "@/utils/format"
import type { Analyst, Client, Department, DemandType, Requester, Tag } from "@/generated/prisma/client"
import { formatHours } from "@/lib/contract-usage"


export const DEMAND_STATUS_LABELS: Record<string, string> = {
  PENDING: "Pendente",
  IN_PROGRESS: "Em Andamento",
  COMPLETED: "Concluída",
  CANCELLED: "Cancelada",
}

export const DEMAND_STATUS_COLORS: Record<string, string> = {
  PENDING: "#f97316",
  IN_PROGRESS: "#3b82f6",
  COMPLETED: "#22c55e",
  CANCELLED: "#ef4444",
}

export const DEMAND_PRIORITY_LABELS: Record<string, string> = { LOW: "Baixa", MEDIUM: "Média", HIGH: "Alta", URGENT: "Urgente" }
export const DEMAND_PRIORITY_COLORS: Record<string, string> = { LOW: "#22c55e", MEDIUM: "#3b82f6", HIGH: "#f97316", URGENT: "#ef4444" }

const FIELD_LABELS: Record<string, string> = {
  name: "Nome",
  description: "Descrição",
  date: "Data de início",
  startTime: "Hora de início",
  endDate: "Data de término",
  endTime: "Hora de término",
  analystIds: "Analistas",
  clientId: "Cliente",
  branchId: "Filial",
  departmentIds: "Setores",
  requesterIds: "Solicitantes",
  demandTypeIds: "Tipos",
  projectId: "Projeto",
  projectTaskId: "Tarefa",
}

const FIELD_TAB: Record<string, string> = {
  name: "identificacao",
  description: "identificacao",
  projectId: "atribuicao",
  projectTaskId: "atribuicao",
  analystIds: "atribuicao",
  clientId: "atribuicao",
  branchId: "atribuicao",
  departmentIds: "atribuicao",
  requesterIds: "atribuicao",
  demandTypeIds: "atribuicao",
  date: "agendamento",
  startTime: "agendamento",
  endDate: "agendamento",
  endTime: "agendamento",
  priority: "agendamento",
  status: "agendamento",
  tagIds: "tags",
  notes: "tags",
}

export type DemandFormCatalogs = {
  analysts: Analyst[]
  clients: Client[]
  branches: BranchOption[]
  /** `clientId` + `departmentIds`/`requesterIds` drive the Cliente → Setores → Solicitantes cascade. */
  requesters: (Requester & { clientIds: string[]; departmentIds?: string[]; branches?: BranchLink[] })[]
  departments: (Department & { clientIds: string[]; requesterIds: string[]; branches?: BranchLink[] })[]
  demandTypes: DemandType[]
  tags: Tag[]
}

export type DemandFormProject = { id: string; code: string; name: string; color: string; clientId: string }

export type DemandFormContext = { projects: DemandFormProject[]; myAnalystId: string | null }

/** Demand being edited — the shape the demands table and the project task sheet already have. */
export type DemandFormEntity = {
  id: string
  name: string
  description: string
  date: string | Date
  startTime: string | Date | null
  endTime: string | Date | null
  priority: string
  status: string
  notes: string | null
  demandAnalysts: { analyst: { id: string } }[]
  client: { id: string } | null
  branch?: { id: string } | null
  demandRequesters: { requester: { id: string } }[]
  demandDepartments: { department: { id: string } }[]
  demandDemandTypes: { demandType: { id: string } }[]
  demandTags: { tag: { id: string } }[]
  project?: { id: string } | null
  projectTask?: { id: string } | null
  /** Series the demand belongs to ("Repetir demanda"). */
  recurrence?: { frequency: string; weekdays: number[]; startDate: string | Date; endDate: string | Date } | null
}

export type DemandFormDefaults = {
  projectId?: string
  projectTaskId?: string
  clientId?: string
  name?: string
  description?: string
  /** Pre-selected analysts (e.g. the task assignee's); falls back to the current user's analyst. */
  analystIds?: string[]
  /** From the stopwatch or a calendar event (`yyyy-MM-dd`, `HH:mm`). */
  date?: string
  startTime?: string
  endDate?: string
  endTime?: string
  /** From a saved template. */
  priority?: string
  departmentIds?: string[]
  demandTypeIds?: string[]
  tagIds?: string[]
}

type TaskOption = { id: string; number: number; title: string }

function toTimeInputValue(d: string | Date | null): string {
  if (!d) return ""
  const date = typeof d === "string" ? new Date(d) : d
  return `${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")}`
}

export function formatDurationHours(minutes: number): string {
  return formatHours(minutes / 60)
}

function monthName(date: string): string {
  return new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(new Date(date))
}

function initialValues(demand: DemandFormEntity | null | undefined, defaults: DemandFormDefaults, myAnalystId: string | null, today: string): CreateDemandInput {
  if (demand) {
    return {
      name: demand.name,
      description: demand.description,
      date: toDateInputValue(demand.date),
      startTime: toTimeInputValue(demand.startTime),
      endDate: toDateInputValue(demand.endTime ?? demand.date),
      endTime: toTimeInputValue(demand.endTime),
      priority: demand.priority,
      status: demand.status,
      notes: demand.notes ?? "",
      analystIds: demand.demandAnalysts.map((da) => da.analyst.id),
      clientId: demand.client?.id || "",
      branchId: demand.branch?.id || "",
      requesterIds: demand.demandRequesters.map((dr) => dr.requester.id),
      departmentIds: demand.demandDepartments.map((dd) => dd.department.id),
      demandTypeIds: demand.demandDemandTypes.map((dt) => dt.demandType.id),
      tagIds: demand.demandTags.map((dt) => dt.tag.id),
      projectId: demand.project?.id || "",
      projectTaskId: demand.projectTask?.id || "",
    } as CreateDemandInput
  }
  return {
    name: defaults.name ?? "",
    description: defaults.description ?? "",
    date: defaults.date ?? today,
    startTime: defaults.startTime ?? "08:00",
    endDate: defaults.endDate ?? defaults.date ?? today,
    endTime: defaults.endTime ?? "09:00",
    priority: defaults.priority ?? "MEDIUM",
    status: "PENDING",
    notes: "",
    analystIds: defaults.analystIds?.length ? defaults.analystIds : myAnalystId ? [myAnalystId] : [],
    clientId: defaults.clientId ?? "",
    branchId: "",
    requesterIds: [],
    departmentIds: [],
    demandTypeIds: defaults.demandTypeIds ?? [],
    tagIds: defaults.tagIds ?? [],
    projectId: defaults.projectId ?? "",
    projectTaskId: defaults.projectTaskId ?? "",
  } as CreateDemandInput
}

interface DemandFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  catalogs: DemandFormCatalogs
  context: DemandFormContext
  /** Present = edit mode. */
  demand?: DemandFormEntity | null
  /** Pre-filled values of a new demand (e.g. "Apontar horas" on a project task). */
  defaults?: DemandFormDefaults
  /** Keeps project (and its client) fixed — used when opened from the project screen. */
  lockProject?: boolean
  /** Tasks of the pre-selected project, when the caller already has them (saves a round trip). */
  initialTasks?: TaskOption[]
  onSaved?: () => void
}

/**
 * The single demand form, shared by /demands and the project screen ("Apontar horas"): a demand
 * linked to a project (+ optional task) is that task's logged hours and consumes the client contract.
 */
export function DemandFormDialog(props: DemandFormDialogProps) {
  const { open, onOpenChange, demand } = props
  const [expanded, setExpanded] = useState(false)
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (!next) setExpanded(false)
      }}
    >
      <DialogContent
        size={expanded ? "fullscreen" : "md"}
        headerActions={
          <WithTooltip label={expanded ? "Tamanho normal" : "Expandir"}>
            <Button type="button" variant="ghost" size="icon-sm" onClick={() => setExpanded((v) => !v)} aria-label={expanded ? "Tamanho normal" : "Expandir"}>
              {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </Button>
          </WithTooltip>
        }
      >
        <DialogHeader>
          <DialogTitle>{demand ? "Editar Demanda" : "Nova Demanda"}</DialogTitle>
        </DialogHeader>
        {/* Mounted per opening so the fields start from the demand/defaults each time. */}
        {open && <DemandFormBody key={demand?.id ?? `new-${props.defaults?.projectTaskId ?? props.defaults?.projectId ?? ""}`} {...props} />}
      </DialogContent>
    </Dialog>
  )
}

function DemandFormBody({ onOpenChange, catalogs, context, demand, defaults = {}, lockProject, initialTasks, onSaved }: DemandFormDialogProps) {
  const { analysts, clients, branches, requesters, departments, demandTypes, tags } = catalogs
  const [loading, setLoading] = useState(false)
  const [activeTab, setActiveTab] = useState("identificacao")
  const [today] = useState(() => new Date().toISOString().slice(0, 10))
  const initial = initialValues(demand, defaults, context.myAnalystId, today)
  // A new demand opened with its client already set (e.g. from a project) gets the same single-option fill.
  if (!demand && initial.clientId) {
    const [branchId = ""] = autoPickSingle([], branchesOfClient(branches, initial.clientId))
    initial.branchId = branchId
    const departmentOptions = departmentsForClient(departments, initial.clientId, [], branchId)
    initial.departmentIds = autoPickSingle(pruneSelection(defaults.departmentIds ?? [], departmentOptions), departmentOptions)
    initial.requesterIds = autoPickSingle([], requestersForDepartments(requesters, departments, initial.clientId, initial.departmentIds, [], branchId))
  }
  const [tasks, setTasks] = useState<{ projectId: string; items: TaskOption[] }>(() => ({
    projectId: initial.projectId ?? "",
    items: initialTasks ?? [],
  }))
  const needsInitialTasks = !!initial.projectId && !initialTasks
  const [loadingTasks, setLoadingTasks] = useState(needsInitialTasks)

  // Editing a demand already linked to a project: load that project's tasks once.
  useEffect(() => {
    if (!needsInitialTasks) return
    let cancelled = false
    listProjectTasksForDemand(initial.projectId!).then((items) => {
      if (cancelled) return
      setTasks({ projectId: initial.projectId!, items })
      setLoadingTasks(false)
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // "Repetir demanda" lives outside react-hook-form: it's sent as one JSON field.
  const [recurrence, setRecurrence] = useState<RecurrenceState>(() => initialRecurrenceState(initial.date, demand?.recurrence))
  const [showRecurrenceErrors, setShowRecurrenceErrors] = useState(false)
  const inSeries = !!demand?.recurrence
  const [scopeDialog, setScopeDialog] = useState<{ data: CreateDemandInput; scope: SeriesScope } | null>(null)
  const [exceedDialog, setExceedDialog] = useState<{ data: CreateDemandInput; scope?: SeriesScope; exceed: UsageExceedView[] } | null>(null)

  const form = useForm<CreateDemandInput>({
    mode: "onChange",
    resolver: zodResolver(demand ? updateDemandSchema : createDemandSchema) as Resolver<CreateDemandInput>,
    defaultValues: initial,
  })
  const errors = form.formState.errors
  const projectId = form.watch("projectId") || ""
  const project = context.projects.find((p) => p.id === projectId)
  const watchedDate = form.watch("date") || ""
  const watchedEndDate = form.watch("endDate") || watchedDate
  const watchedStartTime = form.watch("startTime")
  const watchedEndTime = form.watch("endTime")
  const schedule =
    watchedDate && watchedStartTime && watchedEndTime
      ? { date: watchedDate, startTime: watchedStartTime, endDate: watchedEndDate, endTime: watchedEndTime }
      : null
  const rawMinutes = schedule ? scheduleMinutes(schedule) : 0
  const previewMinutes = rawMinutes > 0 && rawMinutes <= MAX_DEMAND_MINUTES ? rawMinutes : 0
  const parts = schedule && previewMinutes ? splitAtMonthEnd(schedule) : []

  // The end date follows the start date, keeping a same-day or next-day demand as it was.
  function selectDate(next: string) {
    const offset = watchedDate && watchedEndDate ? daysBetween(watchedDate, watchedEndDate) : 0
    form.setValue("date", next, { shouldValidate: true })
    form.setValue("endDate", next ? addDays(next, offset === 1 ? 1 : 0) : "", { shouldValidate: true })
    // The end-time rule depends on both dates.
    void form.trigger("endTime")
  }

  // Errors of the schedule land on end date or end time, so any of the four fields revalidates all.
  function setSchedule(field: "startTime" | "endDate" | "endTime", value: string) {
    form.setValue(field, value, { shouldValidate: true })
    void form.trigger(["endDate", "endTime"])
  }

  async function loadTasks(nextProjectId: string) {
    if (!nextProjectId) return setTasks({ projectId: "", items: [] })
    setLoadingTasks(true)
    const items = await listProjectTasksForDemand(nextProjectId)
    setLoadingTasks(false)
    setTasks({ projectId: nextProjectId, items })
  }

  function selectProject(nextProjectId: string) {
    form.setValue("projectId", nextProjectId, { shouldValidate: true })
    form.setValue("projectTaskId", "", { shouldValidate: true })
    const next = context.projects.find((p) => p.id === nextProjectId)
    if (next) selectClient(next.clientId)
    void loadTasks(nextProjectId)
  }

  // Cascade: client → branch → departments → requesters. Values already saved on the demand stay listed
  // while its client and branch are unchanged, so legacy (unlinked) links don't vanish.
  const clientId = form.watch("clientId") || ""

  // Heads-up when these hours would reach the client's contract (a repeat asks on save instead).
  const overrunKey = clientId && watchedDate && previewMinutes && !recurrence.enabled ? `${clientId}|${watchedDate}|${previewMinutes}` : ""
  const [overrun, setOverrun] = useState<{ key: string; exceed: UsageExceedView[] } | null>(null)
  useEffect(() => {
    if (!overrunKey) return
    let stale = false
    const timer = setTimeout(() => {
      const [client, date, minutes] = overrunKey.split("|")
      previewContractOverrun(client, date, Number(minutes), demand?.id)
        .then((exceed) => !stale && setOverrun({ key: overrunKey, exceed }))
        .catch(() => {})
    }, 500)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [overrunKey, demand?.id])
  const branchId = form.watch("branchId") || ""
  const departmentIds = form.watch("departmentIds") || []
  const isSaved = (nextClientId: string, nextBranchId: string) =>
    !!demand && nextClientId === initial.clientId && nextBranchId === (initial.branchId ?? "")
  const keepSaved = isSaved(clientId, branchId)
  const branchOptions = branchesOfClient(branches, clientId, clientId === initial.clientId ? initial.branchId : null)
  // Demands saved before the client had branches may stay without one.
  // Without a filial, Setores sits beside Cliente and Solicitantes/Tipos share the next row.
  const lastRowSpan = branchOptions.length > 0 ? "md:col-span-2" : "md:col-span-3"
  const branchRequired = branchOptions.length > 0 && !(!!demand && clientId === initial.clientId && !initial.branchId)
  const departmentOptions = departmentsForClient(departments, clientId, keepSaved ? initial.departmentIds : [], branchId)
  const requesterOptions = requestersForDepartments(requesters, departments, clientId, departmentIds, keepSaved ? initial.requesterIds : [], branchId)

  function selectDepartments(nextIds: string[]) {
    form.setValue("departmentIds", nextIds, { shouldValidate: true })
    const keep = keepSaved ? initial.requesterIds : []
    const options = requestersForDepartments(requesters, departments, form.getValues("clientId") || "", nextIds, keep, form.getValues("branchId"))
    const nextRequesterIds = autoPickSingle(pruneSelection(form.getValues("requesterIds") || [], options), options)
    form.setValue("requesterIds", nextRequesterIds, { shouldValidate: form.formState.isSubmitted })
  }

  function selectClient(nextClientId: string) {
    form.setValue("clientId", nextClientId, { shouldValidate: true })
    const saved = !!demand && nextClientId === initial.clientId
    const nextBranchId = saved
      ? (initial.branchId ?? "")
      : (autoPickSingle([], branchesOfClient(branches, nextClientId))[0] ?? "")
    selectBranch(nextBranchId, nextClientId)
  }

  function selectBranch(nextBranchId: string, nextClientId = form.getValues("clientId") || "") {
    form.setValue("branchId", nextBranchId)
    form.clearErrors("branchId")
    const keep = isSaved(nextClientId, nextBranchId)
    const options = departmentsForClient(departments, nextClientId, keep ? initial.departmentIds : [], nextBranchId)
    // A single department/requester option is filled in; with more than one the user picks.
    const nextDepartmentIds = autoPickSingle(pruneSelection(form.getValues("departmentIds") || [], options), options)
    form.setValue("departmentIds", nextDepartmentIds, { shouldValidate: form.formState.isSubmitted })
    const requesterOpts = requestersForDepartments(requesters, departments, nextClientId, nextDepartmentIds, keep ? initial.requesterIds : [], nextBranchId)
    const nextRequesterIds = autoPickSingle(pruneSelection(form.getValues("requesterIds") || [], requesterOpts), requesterOpts)
    form.setValue("requesterIds", nextRequesterIds, { shouldValidate: form.formState.isSubmitted })
  }

  async function save(data: CreateDemandInput, opts: { scope?: SeriesScope; confirmExceed?: boolean } = {}) {
    setLoading(true)
    const formData = new FormData()
    Object.entries(data).forEach(([key, value]) => {
      if (key === "recurrence" || key === "confirmExceed") return
      if (Array.isArray(value)) value.forEach((id) => formData.append(key, id))
      else if (value !== undefined) formData.append(key, String(value))
    })
    // In a series, "Esta demanda" keeps the series as is; the rule only matters for new/following ones.
    if (recurrence.enabled && (!inSeries || opts.scope === "following")) {
      formData.append("recurrence", JSON.stringify({ frequency: recurrence.frequency, weekdays: recurrence.weekdays, endDate: recurrence.endDate }))
    }
    if (opts.scope) formData.append("seriesScope", opts.scope)
    if (opts.confirmExceed) formData.append("confirmExceed", "true")
    const result = demand ? await updateDemand(demand.id, formData) : await createDemand(formData)
    setLoading(false)
    if ("needsConfirmation" in result && result.needsConfirmation) {
      setExceedDialog({ data, scope: opts.scope, exceed: result.exceed })
      return
    }
    if (result.success) {
      const created = "created" in result ? (result.created ?? 0) : 0
      const split = "split" in result && result.split
      const message = demand
        ? split && created === 0
          ? "Demanda atualizada e dividida na virada do mês (2 registros)"
          : created > 0
          ? `Demanda atualizada e ${created} ${created === 1 ? "repetição criada" : "repetições criadas"}`
          : "Demanda atualizada"
        : created > 1
          ? `${created} demandas criadas`
          : "Demanda criada"
      toast.success(message)
      setExceedDialog(null)
      onOpenChange(false)
      onSaved?.()
    } else {
      toast.error(result.error || "Erro ao salvar")
    }
  }

  async function onSubmit(data: CreateDemandInput) {
    if (branchRequired && !data.branchId) {
      form.setError("branchId", { message: "Selecione a filial" })
      setActiveTab("atribuicao")
      toast.error("Verifique o campo: Filial")
      return
    }
    const error = recurrenceError(recurrence, data.date)
    if (error) {
      setShowRecurrenceErrors(true)
      setActiveTab("agendamento")
      toast.error(error)
      return
    }
    // Demand of a series: ask whether the edit applies to this one only or to the following ones too.
    if (inSeries) return setScopeDialog({ data, scope: "this" })
    await save(data)
  }

  function onInvalid(fieldErrors: FieldErrors<CreateDemandInput>) {
    const missing = Object.keys(fieldErrors).map((key) => FIELD_LABELS[key] || key)
    // The schema can't know whether the client has branches, so the filial is flagged along with the rest.
    if (branchRequired && !form.getValues("branchId")) {
      form.setError("branchId", { message: "Selecione a filial" })
      missing.push(FIELD_LABELS.branchId)
    }
    if (missing.length > 0) {
      toast.error(missing.length === 1 ? `Verifique o campo: ${missing[0]}` : `Verifique os campos: ${missing.join(", ")}`)
    }
    const tab = FIELD_TAB[Object.keys(fieldErrors)[0] ?? ""]
    if (tab) setActiveTab(tab)
  }

  const projectItems = context.projects
    .filter((p) => !form.watch("clientId") || lockProject || p.clientId === form.watch("clientId") || p.id === projectId)
    .map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` }))

  return (
    <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <DialogBody>
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as string)}>
          <TabsList className="w-full">
            <TabsTrigger value="identificacao" className="flex-1">Identificação</TabsTrigger>
            <TabsTrigger value="atribuicao" className="flex-1">Atribuição</TabsTrigger>
            <TabsTrigger value="agendamento" className="flex-1">Agendamento</TabsTrigger>
            <TabsTrigger value="tags" className="flex-1">Tags e Notas</TabsTrigger>
          </TabsList>

          <TabsContent value="identificacao" className="mt-4 space-y-4">
            <Field>
              <FieldLabel htmlFor="name">Nome da demanda</FieldLabel>
              <Input id="name" {...form.register("name")} placeholder="Nome da demanda" aria-invalid={!!errors.name} />
              <FieldError errors={[errors.name]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="description">Descrição</FieldLabel>
              <Controller
                control={form.control}
                name="description"
                render={({ field }) => (
                  <MarkdownEditor id="description" label="Descrição da demanda" value={field.value ?? ""} onChange={field.onChange} height={260} preview="live" />
                )}
              />
              <FieldError errors={[errors.description]} />
            </Field>
          </TabsContent>

          <TabsContent value="atribuicao" className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 rounded-xl border p-3 md:grid-cols-2">
              <Field>
                <FieldLabel>Projeto (opcional)</FieldLabel>
                {lockProject && project ? (
                  <div className="flex h-9 items-center gap-2 rounded-md border bg-muted/40 px-3 text-sm">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: project.color }} />
                    {project.code} — {project.name}
                  </div>
                ) : (
                  <Combobox
                    items={[{ value: "", label: "Sem projeto" }, ...projectItems]}
                    value={projectId}
                    onValueChange={selectProject}
                    placeholder="Sem projeto"
                    searchPlaceholder="Buscar projeto..."
                  />
                )}
                <FieldError errors={[errors.projectId]} />
              </Field>
              <Field>
                <FieldLabel>Tarefa do projeto (opcional)</FieldLabel>
                <Combobox
                  items={[{ value: "", label: "Sem tarefa" }, ...tasks.items.map((t) => ({ value: t.id, label: `#${t.number} ${t.title}` }))]}
                  value={form.watch("projectTaskId") || ""}
                  onValueChange={(v) => form.setValue("projectTaskId", v, { shouldValidate: true })}
                  disabled={!projectId || loadingTasks}
                  placeholder={loadingTasks ? "Carregando tarefas..." : "Sem tarefa"}
                  searchPlaceholder="Buscar tarefa..."
                />
                <FieldError errors={[errors.projectTaskId]} />
              </Field>
              <FieldDescription className="md:col-span-2">
                Vinculada a um projeto, a demanda conta como horas apontadas na tarefa e no projeto — e consome o contrato do cliente uma única vez.
              </FieldDescription>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-6">
              <Field className="md:col-span-2">
                <FieldLabel htmlFor="analystIds">Analistas</FieldLabel>
                <MultiSelect
                  items={analysts.map((a) => ({ value: a.id, label: a.name, color: a.color }))}
                  value={form.watch("analystIds") || []}
                  onValueChange={(v) => form.setValue("analystIds", v, { shouldValidate: true })}
                  placeholder="Selecione os analistas"
                  searchPlaceholder="Buscar analista..."
                  emptyText="Nenhum analista encontrado."
                  className={errors.analystIds ? "border-destructive" : undefined}
                />
                <FieldError errors={[errors.analystIds]} />
              </Field>
              <Field className="md:col-span-2">
                <FieldLabel htmlFor="clientId">Cliente</FieldLabel>
                <ClientSelect
                  id="clientId"
                  searchable
                  clients={clients}
                  value={form.watch("clientId")}
                  onValueChange={selectClient}
                  disabled={!!project}
                  invalid={!!errors.clientId}
                />
                {project && <FieldDescription>Definido pelo projeto.</FieldDescription>}
                <FieldError errors={[errors.clientId]} />
              </Field>
              {branchOptions.length > 0 && (
                <Field className="md:col-span-2">
                  <FieldLabel htmlFor="branchId">Filial</FieldLabel>
                  <Combobox
                    items={branchOptions.map((b) => ({ value: b.id, label: b.name, color: b.color }))}
                    value={branchId}
                    onValueChange={(v) => selectBranch(v)}
                    placeholder="Selecione a filial"
                    searchPlaceholder="Buscar filial..."
                  />
                  <FieldError errors={[errors.branchId]} />
                </Field>
              )}
              <Field className="md:col-span-2">
                <FieldLabel htmlFor="departmentIds">Setores</FieldLabel>
                <MultiSelect
                  items={departmentOptions.map((d) => ({ value: d.id, label: d.name, color: d.color }))}
                  value={departmentIds}
                  onValueChange={selectDepartments}
                  placeholder={clientId ? "Selecione os setores" : "Selecione um cliente primeiro"}
                  searchPlaceholder="Buscar setor..."
                  emptyText="Nenhum setor vinculado a este cliente."
                  disabled={!clientId}
                  className={errors.departmentIds ? "border-destructive" : undefined}
                />
                <FieldError errors={[errors.departmentIds]} />
              </Field>
              <Field className={lastRowSpan}>
                <FieldLabel htmlFor="requesterIds">Solicitantes</FieldLabel>
                <MultiSelect
                  items={requesterOptions.map((r) => ({ value: r.id, label: r.name, color: r.color }))}
                  value={form.watch("requesterIds") || []}
                  onValueChange={(v) => form.setValue("requesterIds", v, { shouldValidate: true })}
                  placeholder={departmentIds.length ? "Selecione os solicitantes" : "Selecione um setor primeiro"}
                  searchPlaceholder="Buscar solicitante..."
                  emptyText="Nenhum solicitante vinculado aos setores."
                  disabled={!departmentIds.length}
                  className={errors.requesterIds ? "border-destructive" : undefined}
                />
                <FieldError errors={[errors.requesterIds]} />
              </Field>
              <Field className={lastRowSpan}>
                <FieldLabel htmlFor="demandTypeIds">Tipos</FieldLabel>
                <MultiSelect
                  items={demandTypes.map((d) => ({ value: d.id, label: d.name, color: d.color }))}
                  value={form.watch("demandTypeIds") || []}
                  onValueChange={(v) => form.setValue("demandTypeIds", v, { shouldValidate: true })}
                  placeholder="Selecione os tipos"
                  searchPlaceholder="Buscar tipo..."
                  emptyText="Nenhum tipo encontrado."
                  className={errors.demandTypeIds ? "border-destructive" : undefined}
                />
                <FieldError errors={[errors.demandTypeIds]} />
              </Field>
            </div>
          </TabsContent>

          <TabsContent value="agendamento" className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="date">Data de início</FieldLabel>
                <DatePicker id="date" value={watchedDate} onValueChange={selectDate} aria-invalid={!!errors.date} />
                <FieldError errors={[errors.date]} />
              </Field>
              <Field>
                <FieldLabel htmlFor="startTime">Hora de início</FieldLabel>
                <TimePicker id="startTime" value={watchedStartTime || ""} onValueChange={(v) => setSchedule("startTime", v)} aria-invalid={!!errors.startTime} />
                <FieldError errors={[errors.startTime]} />
              </Field>
              <Field>
                <FieldLabel htmlFor="endDate">Data de término</FieldLabel>
                <DatePicker id="endDate" value={watchedEndDate} onValueChange={(v) => setSchedule("endDate", v)} aria-invalid={!!errors.endDate} />
                <FieldError errors={[errors.endDate]} />
              </Field>
              <Field>
                <FieldLabel htmlFor="endTime">Hora de término</FieldLabel>
                <TimePicker id="endTime" value={watchedEndTime || ""} onValueChange={(v) => setSchedule("endTime", v)} aria-invalid={!!errors.endTime} />
                <FieldError errors={[errors.endTime]} />
              </Field>
            </div>
            {parts.length > 1 && (
              <FieldDescription>
                Cruza a virada do mês: serão salvas 2 demandas ({parts.map((p) => `${formatDurationHours(p.minutes)} em ${monthName(p.date)}`).join(" e ")}).
              </FieldDescription>
            )}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <Field>
                <FieldLabel>Duração</FieldLabel>
                <Input readOnly disabled value={previewMinutes > 0 ? `${formatDurationHours(previewMinutes)}` : "-"} />
              </Field>
              <Field>
                <FieldLabel htmlFor="priority">Prioridade</FieldLabel>
                <Select
                  items={Object.entries(DEMAND_PRIORITY_LABELS).map(([value, label]) => ({ value, label }))}
                  value={form.watch("priority") || "MEDIUM"}
                  onValueChange={(v) => form.setValue("priority", v || "MEDIUM")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {(value: string) => (value ? <ColorBadge label={DEMAND_PRIORITY_LABELS[value]} color={DEMAND_PRIORITY_COLORS[value]} /> : "Selecione")}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(DEMAND_PRIORITY_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        <ColorBadge label={label} color={DEMAND_PRIORITY_COLORS[value]} />
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="status">Status</FieldLabel>
                <Select
                  items={Object.entries(DEMAND_STATUS_LABELS).map(([value, label]) => ({ value, label }))}
                  value={form.watch("status") || "PENDING"}
                  onValueChange={(v) => form.setValue("status", v || "PENDING")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {(value: string) => (value ? <ColorBadge label={DEMAND_STATUS_LABELS[value]} color={DEMAND_STATUS_COLORS[value]} /> : "Selecione")}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(DEMAND_STATUS_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        <ColorBadge label={label} color={DEMAND_STATUS_COLORS[value]} />
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            {overrun && overrun.key === overrunKey && overrun.exceed.length > 0 && (
              <RecurrenceExceedList exceed={overrun.exceed} clientName={clients.find((c) => c.id === clientId)?.name} />
            )}
            <DemandRecurrenceFields
              value={recurrence}
              onChange={setRecurrence}
              date={form.watch("date") || ""}
              durationMinutes={previewMinutes}
              inSeries={inSeries}
              showErrors={showRecurrenceErrors}
            />
          </TabsContent>

          <TabsContent value="tags" className="mt-4 space-y-4">
            <Field>
              <FieldLabel htmlFor="tagIds">Tags</FieldLabel>
              <MultiSelect
                items={tags.map((tag) => ({ value: tag.id, label: tag.name, color: tag.color }))}
                value={form.watch("tagIds") || []}
                onValueChange={(v) => form.setValue("tagIds", v)}
                placeholder="Selecione as tags"
                searchPlaceholder="Buscar tag..."
                emptyText="Nenhuma tag encontrada."
                disabled={tags.length === 0}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="notes">Notas</FieldLabel>
              <Textarea id="notes" {...form.register("notes")} placeholder="Notas adicionais (opcional)" />
            </Field>
          </TabsContent>
        </Tabs>
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>Cancelar</Button>
        <Button type="submit" disabled={loading}>
          {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Salvar
        </Button>
      </DialogFooter>

      <ConfirmDialog
        open={!!scopeDialog}
        onOpenChange={(open) => !open && setScopeDialog(null)}
        title="Editar demanda recorrente"
        description="Aplicar as alterações a quais demandas desta repetição?"
        confirmLabel="Salvar"
        onConfirm={() => {
          if (!scopeDialog) return
          const { data, scope } = scopeDialog
          setScopeDialog(null)
          void save(data, { scope })
        }}
      >
        {scopeDialog && <SeriesScopeChoice action="editar" value={scopeDialog.scope} onChange={(scope) => setScopeDialog({ ...scopeDialog, scope })} />}
      </ConfirmDialog>

      <ConfirmDialog
        open={!!exceedDialog}
        onOpenChange={(open) => !open && !loading && setExceedDialog(null)}
        title="Horas do contrato excedidas"
        description="As demandas desta repetição atingem ou ultrapassam as horas do contrato do cliente. Deseja salvar mesmo assim?"
        confirmLabel="Salvar mesmo assim"
        loading={loading}
        loadingLabel="Salvando..."
        onConfirm={() => exceedDialog && void save(exceedDialog.data, { scope: exceedDialog.scope, confirmExceed: true })}
      >
        {exceedDialog && <RecurrenceExceedList exceed={exceedDialog.exceed} clientName={clients.find((c) => c.id === exceedDialog.data.clientId)?.name} />}
      </ConfirmDialog>
    </form>
  )
}
