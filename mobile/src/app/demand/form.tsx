/**
 * New / edit demand — the web form (components/demands/demand-form-dialog.tsx) in one scrolling
 * screen: Cliente → Setores → Solicitantes cascade, project → task, start/end (next day allowed),
 * repeat, contract-hours confirmation (409) and the server's field errors (422).
 */
import { router, Stack, useLocalSearchParams, useNavigation, usePreventRemove } from "expo-router"
import { useEffect, useMemo, useRef, useState } from "react"
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  type ScrollViewInstance,
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { ApiError, errorMessage } from "@/api/client"
import { currentPeriod, useDemand, useDemandOptions, useProjectTasks, useSaveDemand } from "@/api/hooks"
import type { Demand, DemandInput, DemandOptions, SeriesScope } from "@/api/types"
import { DateField, TimeField } from "@/components/datetime"
import { PickerField, type PickerOption } from "@/components/picker"
import { useToast } from "@/components/toast"
import {
  Banner,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  FieldLabel,
  FieldMessage,
  Muted,
  Row,
  SectionTitle,
  SkeletonList,
  SwitchRow,
  TextField,
} from "@/components/ui"
import { autoPickSingle, branchesOfClient, departmentsForClient, pruneSelection, requestersForDepartments } from "@/lib/cascade"
import { formatDate, formatHours, formatMinutes, todayYmd } from "@/lib/format"
import { DEMAND_STATUSES, PRIORITIES, priorityColor, priorityLabel, statusColor, statusLabel } from "@/lib/labels"
import {
  RECURRENCE_FREQUENCIES,
  WEEKDAY_LETTERS,
  endOfMonth,
  endOfYear,
  initialRecurrenceState,
  recurrenceDates,
  recurrenceError,
  recurrenceOptionLabel,
  type RecurrenceState,
} from "@/lib/recurrence"
import {
  defaultEnd,
  endDateFor,
  roundedNow,
  scheduleError,
  scheduleMinutes,
  shiftStart,
  splitsAtMonthEnd,
} from "@/lib/schedule"
import { font, spacing, useTheme } from "@/theme/theme"

type FormState = {
  name: string
  description: string
  notes: string
  date: string
  startTime: string
  endTime: string
  nextDay: boolean
  priority: string
  status: string
  clientId: string
  branchId: string
  analystIds: string[]
  requesterIds: string[]
  departmentIds: string[]
  demandTypeIds: string[]
  tagIds: string[]
  projectId: string
  projectTaskId: string
}

type Errors = Partial<Record<keyof FormState | "recurrence" | "endDate", string>>

const FIELD_LABELS: Record<string, string> = {
  name: "Nome",
  description: "Descrição",
  clientId: "Cliente",
  branchId: "Filial",
  departmentIds: "Setores",
  requesterIds: "Solicitantes",
  analystIds: "Analistas",
  demandTypeIds: "Tipos de demanda",
  date: "Data",
  startTime: "Início",
  endTime: "Término",
  endDate: "Término",
  projectId: "Projeto",
  projectTaskId: "Tarefa",
  recurrence: "Repetição",
}

function initialForm(demand: Demand | undefined, myAnalystId: string | null): FormState {
  if (demand) {
    return {
      name: demand.name,
      description: demand.description ?? "",
      notes: demand.notes ?? "",
      date: demand.date,
      startTime: demand.startTime ?? "08:00",
      endTime: demand.endTime ?? "09:00",
      nextDay: !!demand.endDate,
      priority: demand.priority,
      status: demand.status,
      clientId: demand.client.id,
      branchId: demand.branch?.id ?? "",
      analystIds: demand.analysts.map((a) => a.id),
      requesterIds: demand.requesters.map((r) => r.id),
      departmentIds: demand.departments.map((d) => d.id),
      demandTypeIds: demand.demandTypes.map((t) => t.id),
      tagIds: demand.tags.map((t) => t.id),
      projectId: demand.project?.id ?? "",
      projectTaskId: demand.projectTask?.id ?? "",
    }
  }
  const start = roundedNow()
  return {
    name: "",
    description: "",
    notes: "",
    date: todayYmd(),
    startTime: start,
    endTime: defaultEnd(start),
    nextDay: defaultEnd(start) <= start,
    priority: "MEDIUM",
    status: "PENDING",
    clientId: "",
    branchId: "",
    analystIds: myAnalystId ? [myAnalystId] : [],
    requesterIds: [],
    departmentIds: [],
    demandTypeIds: [],
    tagIds: [],
    projectId: "",
    projectTaskId: "",
  }
}

/** Route params of "Apontar horas" (project task screen). */
type DemandDefaults = {
  clientId?: string
  projectId?: string
  projectTaskId?: string
  name?: string
  description?: string
  assigneeUserId?: string
}

function withDefaults(form: FormState, defaults: DemandDefaults, catalogs: NonNullable<DemandOptions["form"]>): FormState {
  if (!defaults.projectId || !defaults.clientId) return form
  const branches = branchesOfClient(catalogs.branches, defaults.clientId)
  const branchId = branches.length === 1 ? branches[0].id : ""
  const departments = departmentsForClient(catalogs.departments, defaults.clientId, [], branchId)
  const departmentIds = autoPickSingle([], departments)
  const requesters = requestersForDepartments(catalogs.requesters, catalogs.departments, defaults.clientId, departmentIds, [], branchId)
  const analyst = catalogs.analysts.find((a) => a.userId && a.userId === defaults.assigneeUserId)
  return {
    ...form,
    clientId: defaults.clientId,
    branchId,
    projectId: defaults.projectId,
    projectTaskId: defaults.projectTaskId ?? "",
    name: defaults.name ?? "",
    description: defaults.description ?? "",
    analystIds: analyst ? [analyst.id] : form.analystIds,
    departmentIds,
    requesterIds: autoPickSingle([], requesters),
  }
}

export default function DemandFormScreen() {
  const { id, ...defaults } = useLocalSearchParams<{ id?: string } & DemandDefaults>()
  const editing = !!id
  const options = useDemandOptions(currentPeriod())
  const existing = useDemand(id ?? "")

  if (options.isPending || (editing && existing.isPending)) {
    return (
      <View style={{ flex: 1, padding: spacing.lg }}>
        <Stack.Screen options={{ title: editing ? "Editar demanda" : "Nova demanda" }} />
        <SkeletonList count={5} height={70} />
      </View>
    )
  }
  const error = options.error ?? (editing ? existing.error : null)
  if (error) {
    return (
      <View style={{ flex: 1, padding: spacing.lg }}>
        <ErrorState
          message={errorMessage(error)}
          onRetry={() => void (options.refetch(), editing && existing.refetch())}
        />
      </View>
    )
  }
  if (!options.data?.form) {
    return (
      <View style={{ flex: 1, padding: spacing.lg }}>
        <EmptyState
          icon="lock-closed-outline"
          title="Sem permissão"
          message="Seu perfil não pode cadastrar demandas."
        />
      </View>
    )
  }
  return <DemandForm key={id ?? "new"} options={options.data} demand={existing.data?.demand} defaults={defaults} />
}

function DemandForm({
  options,
  demand,
  defaults,
}: {
  options: DemandOptions
  demand?: Demand
  defaults: DemandDefaults
}) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const toast = useToast()
  const navigation = useNavigation()
  const scrollRef = useRef<ScrollViewInstance>(null)
  const catalogs = options.form!
  const editing = !!demand
  const inSeries = !!demand?.recurrence

  // Read once: a new demand opened from a project task comes prefilled, like the web dialog.
  const [initial] = useState(() =>
    demand ? initialForm(demand, catalogs.myAnalystId) : withDefaults(initialForm(undefined, catalogs.myAnalystId), defaults, catalogs)
  )
  const [form, setForm] = useState<FormState>(initial)
  const [recurrence, setRecurrence] = useState<RecurrenceState>(() =>
    initialRecurrenceState(initial.date, demand?.recurrence)
  )
  // Server (422) errors stay until the field changes; after the first submit the local checks run live.
  const [serverErrors, setServerErrors] = useState<Errors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const save = useSaveDemand(demand?.id)
  // Where to go once saved: navigating waits for the render that releases the discard guard.
  const [doneTarget, setDoneTarget] = useState<{ id?: string } | null>(null)

  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(initial), [form, initial])

  // Leaving with unsaved changes asks first (header back, swipe, Android back button).
  usePreventRemove(dirty && !doneTarget, ({ data }) => {
    Alert.alert("Descartar alterações?", "As alterações feitas nesta demanda serão perdidas.", [
      { text: "Continuar editando", style: "cancel" },
      { text: "Descartar", style: "destructive", onPress: () => navigation.dispatch(data.action) },
    ])
  })

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    if (serverErrors[key]) setServerErrors((e) => ({ ...e, [key]: undefined }))
  }

  // ----- Cascade (same rules as the web form) -----
  // What the saved demand already has stays listed while its client and filial are unchanged.
  const unchanged = (clientId: string, branchId: string) =>
    editing && clientId === initial.clientId && branchId === initial.branchId
  const keepDepartments = unchanged(form.clientId, form.branchId) ? initial.departmentIds : []
  const keepRequesters = unchanged(form.clientId, form.branchId) ? initial.requesterIds : []
  const branchOptions = branchesOfClient(
    catalogs.branches,
    form.clientId,
    form.clientId === initial.clientId ? initial.branchId : undefined
  )
  // New demands and client changes require the filial; an old demand without one stays as it was.
  const branchRequired =
    branchOptions.some((b) => b.active) && (!editing || form.clientId !== initial.clientId || !!initial.branchId)
  const departmentOptions = form.clientId
    ? departmentsForClient(catalogs.departments, form.clientId, keepDepartments, form.branchId)
    : []
  const requesterOptions = form.clientId
    ? requestersForDepartments(
        catalogs.requesters,
        catalogs.departments,
        form.clientId,
        form.departmentIds,
        keepRequesters,
        form.branchId
      )
    : []

  const selectClient = (clientId: string) => {
    setForm((f) => {
      const branches = branchesOfClient(catalogs.branches, clientId)
      const branchId =
        clientId === f.clientId ? f.branchId : clientId === initial.clientId ? initial.branchId : branches.length === 1 ? branches[0].id : ""
      const keep = unchanged(clientId, branchId)
      const deps = departmentsForClient(catalogs.departments, clientId, keep ? initial.departmentIds : [], branchId)
      const departmentIds = autoPickSingle(pruneSelection(f.departmentIds, deps), deps)
      const reqs = requestersForDepartments(
        catalogs.requesters,
        catalogs.departments,
        clientId,
        departmentIds,
        keep ? initial.requesterIds : [],
        branchId
      )
      const requesterIds = autoPickSingle(pruneSelection(f.requesterIds, reqs), reqs)
      const project = catalogs.projects.find((p) => p.id === f.projectId)
      const keepProject = project && project.clientId === clientId
      return {
        ...f,
        clientId,
        branchId,
        departmentIds,
        requesterIds,
        projectId: keepProject ? f.projectId : "",
        projectTaskId: keepProject ? f.projectTaskId : "",
      }
    })
    setServerErrors((e) => ({ ...e, clientId: undefined, branchId: undefined }))
  }

  const selectBranch = (branchId: string) => {
    setForm((f) => {
      const keep = unchanged(f.clientId, branchId)
      const deps = departmentsForClient(catalogs.departments, f.clientId, keep ? initial.departmentIds : [], branchId)
      const departmentIds = autoPickSingle(pruneSelection(f.departmentIds, deps), deps)
      const reqs = requestersForDepartments(
        catalogs.requesters,
        catalogs.departments,
        f.clientId,
        departmentIds,
        keep ? initial.requesterIds : [],
        branchId
      )
      return { ...f, branchId, departmentIds, requesterIds: autoPickSingle(pruneSelection(f.requesterIds, reqs), reqs) }
    })
    setServerErrors((e) => ({ ...e, branchId: undefined }))
  }

  const selectDepartments = (departmentIds: string[]) => {
    setForm((f) => {
      const keep = unchanged(f.clientId, f.branchId)
      const reqs = requestersForDepartments(
        catalogs.requesters,
        catalogs.departments,
        f.clientId,
        departmentIds,
        keep ? initial.requesterIds : [],
        f.branchId
      )
      return { ...f, departmentIds, requesterIds: autoPickSingle(pruneSelection(f.requesterIds, reqs), reqs) }
    })
    setServerErrors((e) => ({ ...e, departmentIds: undefined }))
  }

  // ----- Project → task -----
  const projectOptions: PickerOption[] = catalogs.projects
    .filter((p) => !form.clientId || p.clientId === form.clientId || p.id === form.projectId)
    .map((p) => ({ id: p.id, name: p.name, subtitle: p.code, color: p.color }))
  const tasks = useProjectTasks(form.projectId)
  const taskOptions: PickerOption[] = (tasks.data?.data ?? []).map((t) => ({
    id: t.id,
    name: `#${t.number} · ${t.title}`,
  }))
  if (form.projectTaskId && demand?.projectTask && !taskOptions.some((t) => t.id === form.projectTaskId)) {
    taskOptions.unshift({
      id: demand.projectTask.id,
      name: `#${demand.projectTask.number} · ${demand.projectTask.title}`,
    })
  }

  // ----- Schedule -----
  const minutes = scheduleMinutes(form.startTime, form.endTime, form.nextDay)
  const liveScheduleError = scheduleError(form.startTime, form.endTime, form.nextDay)
  const monthSplit = !liveScheduleError && splitsAtMonthEnd(form.date, form.nextDay, form.endTime)

  const changeDate = (date: string) => {
    setForm((f) => ({ ...f, date }))
    // The repeat follows the demand's date (weekday + end of month) while the user hasn't edited it.
    setRecurrence((r) =>
      r.enabled
        ? r.endDate && r.endDate < date
          ? { ...r, endDate: endOfMonth(date) }
          : r
        : initialRecurrenceState(date)
    )
  }

  const recurrenceActive = recurrence.enabled
  const occurrences = recurrenceActive ? recurrenceDates(recurrence, form.date).length : 0
  const liveRecurrenceError = recurrenceError(recurrence, form.date)

  // ----- Validation & save -----
  const validate = (): Errors => {
    const e: Errors = {}
    const name = form.name.trim()
    if (name.length < 3) e.name = "Informe um nome com pelo menos 3 caracteres"
    else if (name.length > 155) e.name = "O nome pode ter no máximo 155 caracteres"
    if (!form.description.trim()) e.description = "Informe a descrição"
    if (!form.clientId) e.clientId = "Selecione o cliente"
    if (branchRequired && !form.branchId) e.branchId = "Selecione a filial"
    if (!form.departmentIds.length) e.departmentIds = "Selecione ao menos um setor"
    if (!form.requesterIds.length) e.requesterIds = "Selecione ao menos um solicitante"
    if (!form.analystIds.length) e.analystIds = "Selecione ao menos um analista"
    if (!form.demandTypeIds.length) e.demandTypeIds = "Selecione ao menos um tipo"
    if (!form.date) e.date = "Informe a data"
    if (liveScheduleError) e.endTime = liveScheduleError
    if (liveRecurrenceError && (!inSeries || recurrence.enabled)) e.recurrence = liveRecurrenceError
    return e
  }

  const errors: Errors = submitted ? { ...serverErrors, ...validate() } : serverErrors

  const buildInput = (scope?: SeriesScope, confirmExceed?: boolean): DemandInput => ({
    name: form.name.trim(),
    description: form.description.trim(),
    notes: form.notes.trim(),
    date: form.date,
    startTime: form.startTime,
    endDate: endDateFor(form.date, form.nextDay),
    endTime: form.endTime,
    priority: form.priority,
    status: form.status,
    clientId: form.clientId,
    branchId: form.branchId,
    analystIds: form.analystIds,
    requesterIds: form.requesterIds,
    departmentIds: form.departmentIds,
    demandTypeIds: form.demandTypeIds,
    tagIds: form.tagIds,
    projectId: form.projectId,
    projectTaskId: form.projectId ? form.projectTaskId : "",
    // In a series, "Somente esta" keeps the series; the rule only matters for new/following ones.
    recurrence:
      recurrence.enabled && (!inSeries || scope === "following")
        ? { frequency: recurrence.frequency, weekdays: recurrence.weekdays, endDate: recurrence.endDate }
        : undefined,
    seriesScope: scope,
    confirmExceed: confirmExceed || undefined,
  })

  const send = (scope?: SeriesScope, confirmExceed?: boolean) => {
    setFormError(null)
    save.mutate(buildInput(scope, confirmExceed), {
      onSuccess: (result) => {
        const created = result.created ?? 0
        const message = editing
          ? result.split && created === 0
            ? "Demanda atualizada e dividida na virada do mês"
            : created > 0
              ? `Demanda atualizada e ${created} ${created === 1 ? "repetição criada" : "repetições criadas"}`
              : "Demanda atualizada"
          : created > 1
            ? `${created} demandas criadas`
            : result.split
              ? "Demanda criada e dividida na virada do mês"
              : "Demanda criada"
        toast(message)
        setDoneTarget({ id: !editing ? result.demand?.id : undefined })
      },
      onError: (error) => {
        if (error instanceof ApiError && error.code === "NEEDS_CONFIRMATION") {
          const exceed =
            (error.extra.exceed as
              { label: string; contractedHours: number; totalHours: number; excessHours: number }[] | undefined) ?? []
          const lines = exceed
            .map(
              (x) =>
                `• ${x.label}: ${formatHours(x.totalHours)} de ${formatHours(x.contractedHours)} (+${formatHours(x.excessHours)})`
            )
            .join("\n")
          const client = catalogs.clients.find((c) => c.id === form.clientId)?.name ?? "o cliente"
          Alert.alert(
            "Horas do contrato excedidas",
            `Com estas demandas, ${client} passa das horas contratadas:\n\n${lines}\n\nDeseja salvar mesmo assim?`,
            [
              { text: "Revisar", style: "cancel" },
              { text: "Salvar mesmo assim", onPress: () => send(scope, true) },
            ]
          )
          return
        }
        if (error instanceof ApiError && error.status === 422 && Object.keys(error.fieldErrors).length) {
          const next: Errors = {}
          for (const [key, messages] of Object.entries(error.fieldErrors)) {
            const field = (key === "endDate" ? "endTime" : key) as keyof Errors
            next[field] = messages[0]
          }
          setServerErrors(next)
          setFormError(
            `Verifique: ${Object.keys(error.fieldErrors)
              .map((k) => FIELD_LABELS[k] ?? k)
              .join(", ")}`
          )
        } else {
          setFormError(errorMessage(error))
        }
        scrollRef.current?.scrollTo({ y: 0, animated: true })
      },
    })
  }

  const submit = () => {
    if (save.isPending) return
    setSubmitted(true)
    const e = validate()
    if (Object.keys(e).length) {
      const labels = [...new Set(Object.keys(e).map((k) => FIELD_LABELS[k] ?? k))]
      setFormError(
        labels.length === 1 ? `Verifique o campo: ${labels[0]}` : `Verifique os campos: ${labels.join(", ")}`
      )
      scrollRef.current?.scrollTo({ y: 0, animated: true })
      return
    }
    if (inSeries) {
      Alert.alert("Editar demanda repetida", "Aplicar as alterações a:", [
        { text: "Cancelar", style: "cancel" },
        { text: "Somente esta", onPress: () => send("this") },
        { text: "Esta e as seguintes", onPress: () => send("following") },
      ])
      return
    }
    send()
  }

  useEffect(() => {
    if (!doneTarget) return
    if (doneTarget.id) router.replace({ pathname: "/demand/[id]", params: { id: doneTarget.id } })
    else if (router.canGoBack()) router.back()
    else router.replace("/demands")
  }, [doneTarget])

  const cancel = () => (router.canGoBack() ? router.back() : router.replace("/demands"))

  return (
    <>
      <Stack.Screen
        options={{
          title: editing ? "Editar demanda" : "Nova demanda",
          headerLeft: () => (
            <Pressable onPress={cancel} hitSlop={10} accessibilityRole="button" style={{ paddingRight: spacing.md }}>
              <Text style={[font.body, { color: colors.primary }]}>Cancelar</Text>
            </Pressable>
          ),
        }}
      />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 64 : 0}
      >
        <ScrollView
          ref={scrollRef}
          style={{ flex: 1, backgroundColor: colors.background }}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 120 + insets.bottom }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          {formError ? <Banner tone="error" message={formError} /> : null}

          <SectionTitle>Identificação</SectionTitle>
          <Card style={{ gap: spacing.lg }}>
            <TextField
              label="Nome da demanda"
              required
              value={form.name}
              onChangeText={(v) => set("name", v)}
              placeholder="Ex.: Ajuste no relatório de matrículas"
              maxLength={155}
              error={errors.name}
              returnKeyType="next"
            />
            <TextField
              label="Descrição"
              required
              value={form.description}
              onChangeText={(v) => set("description", v)}
              placeholder="O que foi feito ou solicitado"
              multiline
              error={errors.description}
            />
            <View style={{ gap: spacing.sm }}>
              <FieldLabel label="Status" />
              <Row wrap gap={spacing.sm}>
                {DEMAND_STATUSES.map((s) => (
                  <Chip
                    key={s}
                    label={statusLabel(s)}
                    color={statusColor(s)}
                    selected={form.status === s}
                    onPress={() => set("status", s)}
                  />
                ))}
              </Row>
            </View>
            <View style={{ gap: spacing.sm }}>
              <FieldLabel label="Prioridade" />
              <Row wrap gap={spacing.sm}>
                {PRIORITIES.map((p) => (
                  <Chip
                    key={p}
                    label={priorityLabel(p)}
                    color={priorityColor(p)}
                    selected={form.priority === p}
                    onPress={() => set("priority", p)}
                  />
                ))}
              </Row>
            </View>
          </Card>

          <SectionTitle>Atribuição</SectionTitle>
          <Card style={{ gap: spacing.lg }}>
            <PickerField
              label="Cliente"
              required
              options={catalogs.clients.map((c) => ({ id: c.id, name: c.name, color: c.color, inactive: !c.active }))}
              value={form.clientId ? [form.clientId] : []}
              onChange={(ids) => ids[0] && selectClient(ids[0])}
              error={errors.clientId}
              emptyText="Nenhum cliente liberado para você."
            />
            {branchOptions.length > 0 ? (
              <PickerField
                label="Filial"
                required={branchRequired}
                options={branchOptions.map((b) => ({ id: b.id, name: b.name, color: b.color, inactive: !b.active }))}
                value={form.branchId ? [form.branchId] : []}
                onChange={(ids) => selectBranch(ids[0] ?? "")}
                error={errors.branchId}
              />
            ) : null}
            <PickerField
              label="Setores"
              required
              multiple
              options={departmentOptions}
              value={form.departmentIds}
              onChange={selectDepartments}
              disabled={!form.clientId}
              hint={!form.clientId ? "Escolha o cliente primeiro" : undefined}
              emptyText="Nenhum setor cadastrado para este cliente."
              error={errors.departmentIds}
            />
            <PickerField
              label="Solicitantes"
              required
              multiple
              options={requesterOptions.map((r) => ({ id: r.id, name: r.name, color: r.color, inactive: !r.active }))}
              value={form.requesterIds}
              onChange={(ids) => set("requesterIds", ids)}
              disabled={!form.departmentIds.length}
              hint={!form.departmentIds.length ? "Escolha os setores primeiro" : undefined}
              emptyText="Nenhum solicitante ligado a estes setores."
              error={errors.requesterIds}
            />
            <PickerField
              label="Analistas"
              required
              multiple
              options={catalogs.analysts.map((a) => ({ id: a.id, name: a.name, color: a.color, inactive: !a.active }))}
              value={form.analystIds}
              onChange={(ids) => set("analystIds", ids)}
              error={errors.analystIds}
            />
            <PickerField
              label="Tipos de demanda"
              required
              multiple
              options={catalogs.demandTypes.map((t) => ({
                id: t.id,
                name: t.name,
                color: t.color,
                inactive: !t.active,
              }))}
              value={form.demandTypeIds}
              onChange={(ids) => set("demandTypeIds", ids)}
              error={errors.demandTypeIds}
            />
            {projectOptions.length > 0 || form.projectId ? (
              <PickerField
                label="Projeto"
                options={projectOptions}
                value={form.projectId ? [form.projectId] : []}
                onChange={(ids) => setForm((f) => ({ ...f, projectId: ids[0] ?? "", projectTaskId: "" }))}
                allowNone
                noneLabel="Sem projeto"
                placeholder="Sem projeto"
                clearable
                hint="As horas contam no projeto e no contrato do cliente."
                error={errors.projectId}
              />
            ) : null}
            {form.projectId ? (
              <PickerField
                label="Tarefa do projeto"
                options={taskOptions}
                value={form.projectTaskId ? [form.projectTaskId] : []}
                onChange={(ids) => set("projectTaskId", ids[0] ?? "")}
                allowNone
                noneLabel="Sem tarefa"
                placeholder={tasks.isPending ? "Carregando tarefas…" : "Sem tarefa"}
                clearable
                emptyText="Este projeto não tem tarefas abertas."
                error={errors.projectTaskId}
              />
            ) : null}
          </Card>

          <SectionTitle>Agendamento</SectionTitle>
          <Card style={{ gap: spacing.lg }}>
            <DateField label="Data" required value={form.date} onChange={changeDate} error={errors.date} />
            <Row gap={spacing.md} style={{ alignItems: "flex-start" }}>
              <View style={{ flex: 1 }}>
                <TimeField
                  label="Início"
                  required
                  value={form.startTime}
                  onChange={(v) => setForm((f) => ({ ...f, ...shiftStart(f.startTime, f.endTime, f.nextDay, v) }))}
                />
              </View>
              <View style={{ flex: 1 }}>
                <TimeField
                  label="Término"
                  required
                  value={form.endTime}
                  onChange={(v) => set("endTime", v)}
                  error={errors.endTime ? " " : undefined}
                />
              </View>
            </Row>
            <SwitchRow
              label="Termina no dia seguinte"
              description={
                form.nextDay
                  ? `Término em ${formatDate(endDateFor(form.date, true) ?? "")}`
                  : "Para demandas que passam da meia-noite"
              }
              value={form.nextDay}
              onChange={(v) => set("nextDay", v)}
            />
            {errors.endTime ? (
              <FieldMessage text={errors.endTime} error />
            ) : minutes > 0 ? (
              <Row gap={6}>
                <Muted>Duração:</Muted>
                <Text style={[font.body, { color: colors.primary, fontWeight: "700" }]}>{formatMinutes(minutes)}</Text>
              </Row>
            ) : null}
            {monthSplit ? (
              <Banner
                tone="info"
                message="Passa da virada do mês: será salva como duas demandas, uma em cada mês, para as horas contarem certo em cada contrato."
              />
            ) : null}
          </Card>

          <SectionTitle>Repetição</SectionTitle>
          <Card style={{ gap: spacing.lg }}>
            {inSeries ? (
              <Banner
                tone="info"
                message="Esta demanda faz parte de uma série. Mudanças na repetição valem ao escolher “Esta e as seguintes”."
              />
            ) : null}
            <SwitchRow
              label="Repetir demanda"
              description={
                recurrenceActive
                  ? "Cria as próximas ocorrências com os mesmos dados"
                  : "Ex.: todos os dias úteis até o fim do mês"
              }
              value={recurrence.enabled}
              onChange={(enabled) =>
                setRecurrence((r) => ({ ...(r.endDate ? r : initialRecurrenceState(form.date)), enabled }))
              }
            />
            {recurrenceActive ? (
              <RecurrenceFields value={recurrence} onChange={setRecurrence} date={form.date} />
            ) : null}
            {recurrenceActive ? (
              errors.recurrence || (submitted && liveRecurrenceError) ? (
                <FieldMessage text={errors.recurrence ?? liveRecurrenceError ?? ""} error />
              ) : occurrences > 0 ? (
                <Banner
                  tone="success"
                  message={`${occurrences} ${occurrences === 1 ? "demanda" : "demandas"} no total (${formatMinutes(minutes * occurrences)}).`}
                />
              ) : null
            ) : null}
          </Card>

          <SectionTitle>Tags e notas</SectionTitle>
          <Card style={{ gap: spacing.lg }}>
            {catalogs.tags.length > 0 ? (
              <PickerField
                label="Tags"
                multiple
                options={catalogs.tags.map((t) => ({ id: t.id, name: t.name, color: t.color, inactive: !t.active }))}
                value={form.tagIds}
                onChange={(ids) => set("tagIds", ids)}
                placeholder="Nenhuma tag"
              />
            ) : null}
            <TextField
              label="Observações"
              value={form.notes}
              onChangeText={(v) => set("notes", v)}
              placeholder="Anotações internas (opcional)"
              multiline
            />
          </Card>
        </ScrollView>

        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            padding: spacing.lg,
            paddingBottom: insets.bottom + spacing.md,
            backgroundColor: colors.card,
            borderTopWidth: 0.5,
            borderTopColor: colors.border,
            flexDirection: "row",
            gap: spacing.md,
          }}
        >
          <Button title="Cancelar" variant="secondary" onPress={cancel} style={{ flex: 1 }} disabled={save.isPending} />
          <Button
            title={editing ? "Salvar" : "Criar demanda"}
            icon="checkmark"
            onPress={submit}
            loading={save.isPending}
            style={{ flex: 2 }}
          />
        </View>
      </KeyboardAvoidingView>
    </>
  )
}

function RecurrenceFields({
  value,
  onChange,
  date,
}: {
  value: RecurrenceState
  onChange: (v: RecurrenceState) => void
  date: string
}) {
  const { colors } = useTheme()
  const presets = [
    { label: "Fim deste mês", value: endOfMonth(date) },
    { label: "Fim do próximo mês", value: endOfMonth(date, 1) },
    { label: "Fim do ano", value: endOfYear(date) },
  ]
  return (
    <>
      <PickerField
        label="Frequência"
        options={RECURRENCE_FREQUENCIES.map((f) => ({ id: f, name: recurrenceOptionLabel(f, date) }))}
        value={[value.frequency]}
        onChange={(ids) => ids[0] && onChange({ ...value, frequency: ids[0] as RecurrenceState["frequency"] })}
      />
      {value.frequency === "CUSTOM" ? (
        <View style={{ gap: spacing.sm }}>
          <FieldLabel label="Dias da semana" />
          <Row gap={6} style={{ justifyContent: "space-between" }}>
            {WEEKDAY_LETTERS.map((letter, day) => {
              const active = value.weekdays.includes(day)
              return (
                <Pressable
                  key={day}
                  onPress={() =>
                    onChange({
                      ...value,
                      weekdays: active ? value.weekdays.filter((d) => d !== day) : [...value.weekdays, day].sort(),
                    })
                  }
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: active }}
                  accessibilityLabel={["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"][day]}
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 20,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: active ? colors.primary : colors.input,
                    borderWidth: 1,
                    borderColor: active ? colors.primary : colors.border,
                  }}
                >
                  <Text style={[font.body, { color: active ? colors.onPrimary : colors.text, fontWeight: "600" }]}>
                    {letter}
                  </Text>
                </Pressable>
              )
            })}
          </Row>
        </View>
      ) : null}
      <DateField label="Repetir até" value={value.endDate} onChange={(endDate) => onChange({ ...value, endDate })} />
      <Row wrap gap={spacing.sm}>
        {presets.map((p) => (
          <Chip
            key={p.label}
            label={p.label}
            selected={value.endDate === p.value}
            onPress={() => onChange({ ...value, endDate: p.value })}
          />
        ))}
      </Row>
    </>
  )
}
