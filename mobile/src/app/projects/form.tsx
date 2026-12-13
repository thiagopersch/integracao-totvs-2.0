/**
 * New project / Configurações (web project-settings-form): the same seven sections and rules —
 * Geral, Escopo, Prazos e orçamento, Equipe, Etapas, Visualizações and Propriedades.
 */
import { router, Stack, useLocalSearchParams, useNavigation, usePreventRemove } from "expo-router"
import { useEffect, useMemo, useState } from "react"
import { Alert, ScrollView, View } from "react-native"

import { ApiError, errorMessage } from "@/api/client"
import { useRpc, useRpcMutation } from "@/api/rpc"
import { ColorField } from "@/components/color-field"
import { DateField } from "@/components/datetime"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import {
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  FieldMessage,
  IconButton,
  Muted,
  Row,
  Screen,
  SectionTitle,
  SkeletonList,
  SwitchRow,
  TextField,
} from "@/components/ui"
import { formatDate, formatNumber, parseDecimal } from "@/lib/format"
import {
  PRIORITY_COLORS,
  PRIORITY_LABELS,
  PROJECT_HEALTHS,
  PROJECT_STATUSES,
  healthColor,
  healthLabel,
  projectStatusColor,
  projectStatusLabel,
} from "@/lib/labels"
import { CustomFieldInputs, isEmptyValue, type CustomFieldValues } from "@/modules/projects/fields"
import {
  STAGE_CATEGORY_LABELS,
  TASK_STATUSES,
  TASK_STATUS_COLORS,
  VIEW_DESCRIPTIONS,
  VIEW_LABELS,
  WORKSPACE_VIEWS,
  dateKey,
  priorityOptions,
} from "@/modules/projects/shared"
import type { ProjectOptions, ProjectRow, ProjectSettings, TaskStatus, Workspace, WorkspaceView } from "@/modules/projects/types"
import { spacing } from "@/theme/theme"

type StageForm = { key: string; id?: string; name: string; color: string; category: TaskStatus; wipLimit: string }
type PhaseForm = { key: string; id?: string; name: string; color: string; description: string; startDate: string; endDate: string }

type Form = {
  name: string
  description: string
  objective: string
  scope: string
  outOfScope: string
  assumptions: string
  successCriteria: string
  clientId: string
  contractId: string
  managerId: string
  sponsorName: string
  memberIds: string[]
  status: string
  health: string
  priority: string
  plannedStartDate: string
  plannedEndDate: string
  actualStartDate: string
  actualEndDate: string
  budgetHours: string
  budgetAmount: string
  color: string
  dueSoonDays: string
  wipEnforced: boolean
  enabledViews: WorkspaceView[]
  defaultView: WorkspaceView
  stages: StageForm[]
  phases: PhaseForm[]
  customFields: CustomFieldValues
}

const SECTIONS = [
  ["geral", "Geral"],
  ["escopo", "Escopo"],
  ["prazos", "Prazos e orçamento"],
  ["equipe", "Equipe"],
  ["etapas", "Etapas"],
  ["visualizacoes", "Visualizações"],
  ["propriedades", "Propriedades"],
] as const
type Section = (typeof SECTIONS)[number][0]

/** Section of each field, to jump to the first invalid one. */
const FIELD_SECTION: Record<string, Section> = {
  name: "geral",
  color: "geral",
  clientId: "geral",
  contractId: "geral",
  description: "geral",
  objective: "escopo",
  scope: "escopo",
  outOfScope: "escopo",
  assumptions: "escopo",
  successCriteria: "escopo",
  plannedStartDate: "prazos",
  plannedEndDate: "prazos",
  actualStartDate: "prazos",
  actualEndDate: "prazos",
  budgetHours: "prazos",
  budgetAmount: "prazos",
  dueSoonDays: "prazos",
  managerId: "equipe",
  memberIds: "equipe",
  stages: "etapas",
  phases: "etapas",
  enabledViews: "visualizacoes",
  defaultView: "visualizacoes",
  settings: "visualizacoes",
  customFields: "propriedades",
}

const DEFAULT_STAGES: [string, string, TaskStatus][] = [
  ["Backlog", "#94a3b8", "BACKLOG"],
  ["A fazer", "#8b5cf6", "TODO"],
  ["Em andamento", "#3b82f6", "IN_PROGRESS"],
  ["Em revisão", "#06b6d4", "IN_REVIEW"],
  ["Bloqueada", "#ef4444", "BLOCKED"],
  ["Concluída", "#22c55e", "DONE"],
  ["Cancelada", "#6b7280", "CANCELLED"],
]
const SUGGESTED_PHASES: [string, string][] = [
  ["Iniciação", "#8b5cf6"],
  ["Planejamento", "#3b82f6"],
  ["Execução", "#f59e0b"],
  ["Monitoramento e controle", "#06b6d4"],
  ["Encerramento", "#22c55e"],
]
const CONTRACT_STATUS: Record<string, string> = { ACTIVE: "Ativo", SUSPENDED: "Suspenso", EXPIRED: "Expirado", CANCELLED: "Cancelado" }

let counter = 0
const newKey = () => `row-${++counter}`

function initialForm(p?: ProjectRow): Form {
  const settings: ProjectSettings = p?.settings ?? { enabledViews: [...WORKSPACE_VIEWS], defaultView: "kanban" }
  return {
    name: p?.name ?? "",
    description: p?.description ?? "",
    objective: p?.objective ?? "",
    scope: p?.scope ?? "",
    outOfScope: p?.outOfScope ?? "",
    assumptions: p?.assumptions ?? "",
    successCriteria: p?.successCriteria ?? "",
    clientId: p?.client?.id ?? "",
    contractId: p?.contract?.id ?? "",
    managerId: p?.manager?.id ?? "",
    sponsorName: p?.sponsorName ?? "",
    memberIds: p?.members.map((m) => m.userId) ?? [],
    status: p?.status ?? "PLANNING",
    health: p?.manualHealth ?? "",
    priority: p?.priority ?? "MEDIUM",
    plannedStartDate: dateKey(p?.plannedStartDate),
    plannedEndDate: dateKey(p?.plannedEndDate),
    actualStartDate: dateKey(p?.actualStartDate),
    actualEndDate: dateKey(p?.actualEndDate),
    budgetHours: p?.budgetHours != null ? String(p.budgetHours).replace(".", ",") : "",
    budgetAmount: p?.budgetAmount != null ? formatNumber(p.budgetAmount, 2, true) : "",
    color: p?.color ?? "#6366f1",
    dueSoonDays: settings.dueSoonDays != null ? String(settings.dueSoonDays) : "",
    wipEnforced: !!settings.wipEnforced,
    enabledViews: settings.enabledViews,
    defaultView: settings.defaultView,
    stages: p
      ? p.stages.map((s) => ({
          key: s.id,
          id: s.id,
          name: s.name,
          color: s.color,
          category: s.category,
          wipLimit: s.wipLimit ? String(s.wipLimit) : "",
        }))
      : DEFAULT_STAGES.map(([name, color, category]) => ({ key: newKey(), name, color, category, wipLimit: "" })),
    phases:
      p?.phases.map((ph) => ({
        key: ph.id,
        id: ph.id,
        name: ph.name,
        color: ph.color,
        description: ph.description ?? "",
        startDate: dateKey(ph.startDate),
        endDate: dateKey(ph.endDate),
      })) ?? [],
    customFields: p?.customFields ?? {},
  }
}

const optionalNumber = (text: string) => (text.trim() ? parseDecimal(text) : null)

/** The schema's rules with its messages; the server checks them all again. */
function validate(form: Form, defs: ProjectOptions["defs"]): Record<string, string> {
  const errors: Record<string, string> = {}
  if (!form.name.trim()) errors.name = "Nome é obrigatório"
  if (form.plannedStartDate && form.plannedEndDate && form.plannedEndDate < form.plannedStartDate) {
    errors.plannedEndDate = "Término previsto deve ser igual ou posterior ao início"
  }
  if (form.actualStartDate && form.actualEndDate && form.actualEndDate < form.actualStartDate) {
    errors.actualEndDate = "Término real deve ser igual ou posterior ao início real"
  }
  const days = form.dueSoonDays.trim() ? Number(form.dueSoonDays) : null
  if (days !== null && (!Number.isInteger(days) || days < 0 || days > 30)) errors.dueSoonDays = "Informe de 0 a 30 dias"
  const names = form.stages.map((s) => s.name.trim().toLocaleLowerCase("pt-BR"))
  const repeated = form.stages.find((s, i) => names.indexOf(names[i]) !== i)
  if (form.stages.some((s) => !s.name.trim())) errors.stages = "Informe o nome de todas as etapas"
  else if (!form.stages.some((s) => s.category === "DONE")) errors.stages = "Inclua ao menos uma etapa do tipo “Concluída”"
  else if (repeated) errors.stages = `Etapa “${repeated.name}” repetida`
  else if (form.stages.some((s) => s.wipLimit && !(Number.isInteger(Number(s.wipLimit)) && Number(s.wipLimit) >= 1))) {
    errors.stages = "Limite WIP deve ser um número inteiro a partir de 1"
  }
  if (form.phases.some((ph) => !ph.name.trim())) errors.phases = "Informe o nome de todas as fases"
  else if (form.phases.some((ph) => ph.startDate && ph.endDate && ph.endDate < ph.startDate)) {
    errors.phases = "Fim deve ser igual ou posterior ao início"
  }
  if (!form.enabledViews.length) errors.enabledViews = "Escolha ao menos uma visualização"
  else if (!form.enabledViews.includes(form.defaultView)) errors.defaultView = "A visualização padrão precisa estar habilitada"
  if (defs.some((d) => d.required && (d.type === "CHECKBOX" ? form.customFields[d.id] !== true : d.type !== "BOOLEAN" && isEmptyValue(form.customFields[d.id])))) {
    errors.customFields = "Preencha as propriedades obrigatórias"
  }
  return errors
}

function payload(form: Form) {
  const { stages, phases, dueSoonDays, wipEnforced, enabledViews, defaultView, ...rest } = form
  return {
    ...rest,
    health: form.health || null,
    budgetHours: optionalNumber(form.budgetHours),
    budgetAmount: optionalNumber(form.budgetAmount),
    settings: {
      enabledViews,
      defaultView,
      wipEnforced,
      ...(dueSoonDays.trim() ? { dueSoonDays: Number(dueSoonDays) } : {}),
    },
    stages: stages.map(({ key, wipLimit, ...s }) => ({ ...s, wipLimit: wipLimit.trim() ? Number(wipLimit) : null })),
    phases: phases.map(({ key, ...ph }) => ph),
  }
}

export default function ProjectFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>()
  const options = useRpc<ProjectOptions>("projects.options")
  const workspace = useRpc<Workspace | null>("projects.workspace", [id ?? ""], { enabled: !!id })
  const title = id ? "Configurações" : "Novo projeto"

  if (options.isPending || (id && workspace.isPending)) {
    return (
      <Screen>
        <Stack.Screen options={{ title }} />
        <SkeletonList count={5} height={70} />
      </Screen>
    )
  }
  const error = options.error ?? (id ? workspace.error : null)
  if (error || !options.data) {
    return (
      <Screen>
        <ErrorState message={errorMessage(error)} onRetry={() => void (options.refetch(), id && workspace.refetch())} />
      </Screen>
    )
  }
  const project = workspace.data?.project
  const allowed = id ? options.data.can.update && !!project : options.data.can.create
  if (!allowed) {
    return (
      <Screen>
        <Stack.Screen options={{ title }} />
        <EmptyState icon="lock-closed-outline" title="Sem acesso" message="Projeto não encontrado ou sem permissão." />
      </Screen>
    )
  }
  return <ProjectForm key={id ?? "new"} options={options.data} project={id ? project : undefined} />
}

function ProjectForm({ options, project }: { options: ProjectOptions; project?: ProjectRow }) {
  const toast = useToast()
  const navigation = useNavigation()
  const [initial] = useState(() => initialForm(project))
  const [form, setForm] = useState<Form>(initial)
  const [section, setSection] = useState<Section>("geral")
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [done, setDone] = useState<string | null>(null)
  const save = useRpcMutation<{ data?: { id: string } }>(project ? "projects.update" : "projects.create", {
    invalidate: ["dashboard"],
  })

  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(initial), [form, initial])
  usePreventRemove(dirty && !done, ({ data }) => {
    Alert.alert("Descartar alterações?", "As alterações feitas neste projeto serão perdidas.", [
      { text: "Continuar editando", style: "cancel" },
      { text: "Descartar", style: "destructive", onPress: () => navigation.dispatch(data.action) },
    ])
  })

  // Navigating waits for the render that releases the discard guard.
  useEffect(() => {
    if (!done) return
    if (project) router.back()
    else router.replace({ pathname: "/projects/[id]", params: { id: done } })
  }, [done, project])

  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    if (errors[key]) setErrors(({ [key]: _gone, ...others }) => others)
  }

  const contracts = useMemo(() => {
    const active = options.contracts.filter((c) => c.clientId === form.clientId)
    // An inactive contract the project already uses stays selectable.
    const current = project?.contract
    return current && project?.client?.id === form.clientId && !active.some((c) => c.id === current.id)
      ? [{ ...current, clientId: form.clientId }, ...active]
      : active
  }, [options.contracts, form.clientId, project])

  const selectClient = (clientId: string) => {
    const client = options.clients.find((c) => c.id === clientId)
    setForm((f) => ({
      ...f,
      clientId,
      // The project inherits the client's color; it can still be changed afterwards.
      color: client ? client.color : f.color,
      contractId: options.contracts.some((c) => c.id === f.contractId && c.clientId === clientId) ? f.contractId : "",
    }))
  }

  const usersWithoutAccess = form.clientId
    ? options.users
        .filter((u) => (form.memberIds.includes(u.id) || u.id === form.managerId) && !u.clientIds.includes(form.clientId))
        .map((u) => u.name)
    : []

  const toggleView = (view: WorkspaceView, checked: boolean) => {
    const next = checked
      ? WORKSPACE_VIEWS.filter((v) => v === view || form.enabledViews.includes(v))
      : form.enabledViews.filter((v) => v !== view)
    set("enabledViews", next)
    if (!next.includes(form.defaultView) && next[0]) set("defaultView", next[0])
  }

  const setStage = (key: string, patch: Partial<StageForm>) =>
    set("stages", form.stages.map((s) => (s.key === key ? { ...s, ...patch } : s)))
  const setPhase = (key: string, patch: Partial<PhaseForm>) =>
    set("phases", form.phases.map((p) => (p.key === key ? { ...p, ...patch } : p)))
  const move = <T,>(list: T[], index: number, by: -1 | 1) => {
    const next = [...list]
    const [item] = next.splice(index, 1)
    next.splice(index + by, 0, item)
    return next
  }

  const jumpTo = (found: Record<string, string>) => {
    const first = Object.keys(found)[0]
    if (first && FIELD_SECTION[first]) setSection(FIELD_SECTION[first])
    toast("Verifique os campos destacados", "error")
  }

  const submit = () => {
    const found = validate(form, options.defs)
    setErrors(found)
    if (Object.keys(found).length) return jumpTo(found)
    const input = payload(form)
    save.mutate(project ? [project.id, input] : [input], {
      onSuccess: (result) => {
        toast(project ? "Projeto atualizado" : "Projeto criado")
        setDone(project?.id ?? result.data?.id ?? "")
      },
      onError: (err) => {
        if (err instanceof ApiError && Object.keys(err.fieldErrors).length) {
          const server = Object.fromEntries(
            Object.entries(err.fieldErrors).map(([k, v]) => [k, Array.isArray(v) ? v[0] : String(v)])
          )
          setErrors(server)
          jumpTo(server)
        } else toast(errorMessage(err), "error")
      },
    })
  }

  const text = (key: "name" | "description" | "sponsorName", label: string, placeholder: string, multiline = false) => (
    <TextField
      label={label}
      value={form[key]}
      onChangeText={(t) => set(key, t)}
      placeholder={placeholder}
      multiline={multiline}
      error={errors[key]}
      required={key === "name"}
    />
  )
  const long = (key: "objective" | "scope" | "outOfScope" | "assumptions" | "successCriteria", label: string, placeholder: string) => (
    <TextField
      label={label}
      value={form[key]}
      onChangeText={(t) => set(key, t)}
      placeholder={placeholder}
      multiline
      error={errors[key]}
    />
  )
  const select = (label: string, key: "status" | "health" | "priority", list: { id: string; name: string; color?: string }[], empty?: string) => (
    <PickerField
      label={label}
      options={list}
      value={form[key] ? [form[key]] : []}
      onChange={(ids) => set(key, ids[0] ?? "")}
      placeholder={empty}
      clearable={!!empty}
    />
  )

  return (
    <>
      <Stack.Screen options={{ title: project ? `Configurações — ${project.code}` : "Novo projeto" }} />
      <Screen keyboard>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
          {SECTIONS.map(([key, label]) => (
            <Chip
              key={key}
              label={label}
              selected={section === key}
              icon={Object.keys(errors).some((e) => FIELD_SECTION[e] === key) ? "alert-circle" : undefined}
              onPress={() => setSection(key)}
            />
          ))}
        </ScrollView>

        {section === "geral" ? (
          <Card>
            {project ? <Muted>Código {project.code} (gerado automaticamente)</Muted> : null}
            {text("name", "Nome do projeto", "Ex.: Implantação TOTVS RM — Financeiro")}
            <ColorField label="Cor" value={form.color} onChange={(v) => set("color", v)} error={errors.color} />
            <PickerField
              label="Cliente"
              options={options.clients.map((c) => ({ id: c.id, name: c.name, color: c.color }))}
              value={form.clientId ? [form.clientId] : []}
              onChange={(ids) => selectClient(ids[0] ?? "")}
              placeholder="Projeto interno (sem cliente)"
              clearable
              hint="Necessário para apontar horas (as horas viram demandas do cliente)."
              error={errors.clientId}
            />
            <PickerField
              label="Contrato de referência"
              options={contracts.map((c) => ({
                id: c.id,
                name: `${formatNumber(c.contractedHours)}h/mês · desde ${formatDate(dateKey(c.startDate))} · ${CONTRACT_STATUS[c.status] ?? c.status}`,
              }))}
              value={form.contractId ? [form.contractId] : []}
              onChange={(ids) => set("contractId", ids[0] ?? "")}
              placeholder="Sem contrato"
              clearable
              disabled={!form.clientId}
              hint="As demandas do projeto consomem as horas do contrato do cliente."
              error={errors.contractId}
            />
            {select("Status", "status", PROJECT_STATUSES.map((s) => ({ id: s, name: projectStatusLabel(s), color: projectStatusColor(s) })))}
            {select("Saúde", "health", PROJECT_HEALTHS.map((h) => ({ id: h, name: healthLabel(h), color: healthColor(h) })), "Automática")}
            {select("Prioridade", "priority", priorityOptions.map((p) => ({ ...p, name: PRIORITY_LABELS[p.id], color: PRIORITY_COLORS[p.id] })))}
            {text("description", "Descrição", "Resumo do projeto em poucas linhas", true)}
          </Card>
        ) : null}

        {section === "escopo" ? (
          <>
            <Card>
              <SectionTitle>Por quê</SectionTitle>
              <Muted>O problema ou oportunidade que justifica o projeto e o resultado de negócio esperado.</Muted>
              {long("objective", "Objetivo e justificativa", "Ex.: Reduzir de 5 para 2 dias o fechamento mensal.")}
            </Card>
            <Card>
              <SectionTitle>O quê</SectionTitle>
              <Muted>O que será entregue e o que não faz parte. Aceita markdown.</Muted>
              {long("scope", "Escopo incluído (entregas)", "- Parametrização do módulo X")}
              {long("outOfScope", "Fora do escopo", "- Migração de dados históricos")}
            </Card>
            <Card>
              <SectionTitle>Condições</SectionTitle>
              {long("assumptions", "Premissas e restrições", "Premissas: ambiente de homologação disponível")}
              {long("successCriteria", "Critérios de sucesso e aceite", "- Aceite formal do patrocinador")}
            </Card>
          </>
        ) : null}

        {section === "prazos" ? (
          <>
            <Card>
              <SectionTitle>Prazos</SectionTitle>
              <Muted>O início real é preenchido ao entrar em andamento e o término real ao concluir.</Muted>
              {(
                [
                  ["plannedStartDate", "Início previsto"],
                  ["plannedEndDate", "Término previsto"],
                  ["actualStartDate", "Início real"],
                  ["actualEndDate", "Término real"],
                ] as const
              ).map(([key, label]) => (
                <Row key={key} style={{ alignItems: "flex-end" }}>
                  <View style={{ flex: 1 }}>
                    <DateField label={label} value={form[key]} onChange={(v) => set(key, v)} error={errors[key]} />
                  </View>
                  {form[key] ? <IconButton icon="close-circle-outline" label={`Limpar ${label}`} onPress={() => set(key, "")} /> : null}
                </Row>
              ))}
            </Card>
            <Card>
              <SectionTitle>Orçamento</SectionTitle>
              <TextField
                label="Orçamento em horas"
                value={form.budgetHours}
                onChangeText={(t) => set("budgetHours", t)}
                keyboardType="decimal-pad"
                placeholder="0"
                error={errors.budgetHours}
              />
              <TextField
                label="Orçamento financeiro (R$)"
                value={form.budgetAmount}
                onChangeText={(t) => set("budgetAmount", t)}
                keyboardType="decimal-pad"
                placeholder="0,00"
                error={errors.budgetAmount}
              />
              <SectionTitle>Alertas de prazo</SectionTitle>
              <TextField
                label="Avisar o responsável com antecedência de (dias)"
                value={form.dueSoonDays}
                onChangeText={(t) => set("dueSoonDays", t.replace(/\D/g, ""))}
                keyboardType="number-pad"
                placeholder="2"
                hint="Tarefas atrasadas também geram alerta."
                error={errors.dueSoonDays}
              />
            </Card>
          </>
        ) : null}

        {section === "equipe" ? (
          <Card>
            <PickerField
              label="Gerente do projeto"
              options={options.users.map((u) => ({ id: u.id, name: u.name }))}
              value={form.managerId ? [form.managerId] : []}
              onChange={(ids) => set("managerId", ids[0] ?? "")}
              placeholder="Sem gerente"
              clearable
              error={errors.managerId}
            />
            {text("sponsorName", "Patrocinador (sponsor)", "Quem patrocina e aprova o projeto")}
            <PickerField
              label="Membros da equipe"
              multiple
              options={options.users.map((u) => ({ id: u.id, name: u.name }))}
              value={form.memberIds}
              onChange={(ids) => set("memberIds", ids)}
              placeholder="Selecione os membros"
              hint="O gerente entra automaticamente na equipe. Só membros podem ser responsáveis por tarefas."
              error={errors.memberIds}
            />
            {usersWithoutAccess.length ? (
              <FieldMessage error text={`Sem acesso ao cliente selecionado: ${usersWithoutAccess.join(", ")}. Libere o cliente no cadastro do usuário.`} />
            ) : null}
          </Card>
        ) : null}

        {section === "etapas" ? (
          <>
            <SectionTitle>Fases do projeto</SectionTitle>
            <Muted>Grandes blocos do ciclo de vida, com datas. Agrupam as tarefas no cronograma.</Muted>
            {errors.phases ? <FieldMessage error text={errors.phases} /> : null}
            {!form.phases.length ? (
              <Card>
                <Muted>Nenhuma fase definida — as tarefas ficam numa lista única no cronograma.</Muted>
                <Button
                  title="Usar fases sugeridas (PMBOK)"
                  variant="secondary"
                  compact
                  icon="sparkles-outline"
                  onPress={() =>
                    set(
                      "phases",
                      SUGGESTED_PHASES.map(([name, color]) => ({ key: newKey(), name, color, description: "", startDate: "", endDate: "" }))
                    )
                  }
                />
              </Card>
            ) : null}
            {form.phases.map((phase, i) => (
              <Card key={phase.key} accent={phase.color}>
                <RowActions
                  title={`Fase ${i + 1}`}
                  onUp={i ? () => set("phases", move(form.phases, i, -1)) : undefined}
                  onDown={i < form.phases.length - 1 ? () => set("phases", move(form.phases, i, 1)) : undefined}
                  onRemove={() => set("phases", form.phases.filter((p) => p.key !== phase.key))}
                />
                <TextField label="Nome" value={phase.name} onChangeText={(t) => setPhase(phase.key, { name: t })} placeholder="Ex.: Planejamento" required />
                <ColorField label="Cor" value={phase.color} onChange={(v) => setPhase(phase.key, { color: v })} />
                <DateField label="Início" value={phase.startDate} onChange={(v) => setPhase(phase.key, { startDate: v })} />
                <DateField label="Fim" value={phase.endDate} onChange={(v) => setPhase(phase.key, { endDate: v })} />
                <TextField
                  label="Entregas / objetivo (opcional)"
                  value={phase.description}
                  onChangeText={(t) => setPhase(phase.key, { description: t })}
                  multiline
                />
              </Card>
            ))}
            <Button
              title="Adicionar fase"
              variant="secondary"
              icon="add"
              onPress={() => set("phases", [...form.phases, { key: newKey(), name: "", color: "#0ea5e9", description: "", startDate: "", endDate: "" }])}
            />

            <SectionTitle>Fluxo de trabalho (colunas do Kanban)</SectionTitle>
            <Muted>
              Etapas pelas quais cada tarefa passa, na ordem das colunas. O tipo define como a etapa conta no progresso e na saúde do projeto.
            </Muted>
            {errors.stages ? <FieldMessage error text={errors.stages} /> : null}
            {form.stages.map((stage, i) => (
              <Card key={stage.key} accent={stage.color}>
                <RowActions
                  title={`Etapa ${i + 1}`}
                  onUp={i ? () => set("stages", move(form.stages, i, -1)) : undefined}
                  onDown={i < form.stages.length - 1 ? () => set("stages", move(form.stages, i, 1)) : undefined}
                  onRemove={form.stages.length > 1 ? () => set("stages", form.stages.filter((s) => s.key !== stage.key)) : undefined}
                />
                <TextField label="Nome" value={stage.name} onChangeText={(t) => setStage(stage.key, { name: t })} placeholder="Ex.: Homologação" required />
                <ColorField label="Cor" value={stage.color} onChange={(v) => setStage(stage.key, { color: v })} />
                <PickerField
                  label="Tipo (como conta no progresso)"
                  options={TASK_STATUSES.map((s) => ({ id: s, name: STAGE_CATEGORY_LABELS[s], color: TASK_STATUS_COLORS[s] }))}
                  value={[stage.category]}
                  onChange={(ids) => setStage(stage.key, { category: (ids[0] as TaskStatus) ?? "TODO" })}
                />
                <TextField
                  label="Limite WIP"
                  value={stage.wipLimit}
                  onChangeText={(t) => setStage(stage.key, { wipLimit: t.replace(/\D/g, "") })}
                  keyboardType="number-pad"
                  placeholder="Sem limite"
                />
              </Card>
            ))}
            <Button
              title="Adicionar etapa"
              variant="secondary"
              icon="add"
              onPress={() => set("stages", [...form.stages, { key: newKey(), name: "", color: "#64748b", category: "IN_PROGRESS", wipLimit: "" }])}
            />
            <Card>
              <Muted>
                WIP (trabalho em andamento) é o máximo de tarefas que podem estar ao mesmo tempo numa etapa. Com o bloqueio ligado, o Kanban impede
                mover tarefas para uma etapa cheia; desligado, a coluna apenas fica em vermelho.
              </Muted>
              <SwitchRow label="Bloquear ao exceder o WIP" value={form.wipEnforced} onChange={(v) => set("wipEnforced", v)} />
            </Card>
          </>
        ) : null}

        {section === "visualizacoes" ? (
          <Card>
            <Muted>Escolha quais visões a equipe usa neste projeto e qual abre por padrão.</Muted>
            {WORKSPACE_VIEWS.map((view) => (
              <SwitchRow
                key={view}
                label={VIEW_LABELS[view]}
                description={VIEW_DESCRIPTIONS[view]}
                value={form.enabledViews.includes(view)}
                onChange={(v) => toggleView(view, v)}
              />
            ))}
            {errors.enabledViews ? <FieldMessage error text={errors.enabledViews} /> : null}
            <PickerField
              label="Abrir o projeto em"
              options={form.enabledViews.map((v) => ({ id: v, name: VIEW_LABELS[v] }))}
              value={[form.defaultView]}
              onChange={(ids) => ids[0] && set("defaultView", ids[0] as WorkspaceView)}
              error={errors.defaultView}
            />
          </Card>
        ) : null}

        {section === "propriedades" ? (
          <Card>
            {options.defs.length ? (
              <CustomFieldInputs
                defs={options.defs}
                values={form.customFields}
                users={options.users}
                onChange={(fieldId, value) => set("customFields", { ...form.customFields, [fieldId]: value })}
              />
            ) : (
              <Muted>Campos complementares definidos em Projetos → Propriedades. Nenhum ainda.</Muted>
            )}
            {errors.customFields ? <FieldMessage error text={errors.customFields} /> : null}
          </Card>
        ) : null}

        <Button title={project ? "Salvar alterações" : "Criar projeto"} onPress={submit} loading={save.isPending} />
      </Screen>
    </>
  )
}

function RowActions({ title, onUp, onDown, onRemove }: { title: string; onUp?: () => void; onDown?: () => void; onRemove?: () => void }) {
  return (
    <Row>
      <Muted style={{ flex: 1, fontWeight: "700" }}>{title}</Muted>
      {onUp ? <IconButton icon="arrow-up" label={`Subir ${title}`} onPress={onUp} /> : null}
      {onDown ? <IconButton icon="arrow-down" label={`Descer ${title}`} onPress={onDown} /> : null}
      {onRemove ? <IconButton icon="trash-outline" label={`Remover ${title}`} onPress={onRemove} /> : null}
    </Row>
  )
}
