/** New / edit task (web task-form-dialog): Detalhes, Planejamento, Acompanhamento and Propriedades. */
import { router, Stack, useLocalSearchParams, useNavigation, usePreventRemove } from "expo-router"
import { useEffect, useMemo, useState } from "react"
import { Alert, ScrollView, View } from "react-native"

import { ApiError, errorMessage } from "@/api/client"
import { useRpc, useRpcMutation } from "@/api/rpc"
import { DateField } from "@/components/datetime"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import { Button, Card, Chip, EmptyState, ErrorState, FieldMessage, IconButton, Row, Screen, SkeletonList, SwitchRow, TextField } from "@/components/ui"
import { parseDecimal } from "@/lib/format"
import { CustomFieldInputs, isEmptyValue, type CustomFieldValues } from "@/modules/projects/fields"
import { dateKey, descendantIds, priorityOptions, taskKey } from "@/modules/projects/shared"
import type { TaskDetail, Workspace } from "@/modules/projects/types"
import { spacing } from "@/theme/theme"

type Params = { projectId: string; id?: string; parentId?: string; stageId?: string; startDate?: string; dueDate?: string }

export default function TaskFormScreen() {
  const params = useLocalSearchParams<Params>()
  const workspace = useRpc<Workspace | null>("projects.workspace", [params.projectId])
  const task = useRpc<TaskDetail | null>("projects.task", [params.projectId, params.id ?? ""], { enabled: !!params.id })
  const title = params.id ? "Editar tarefa" : "Nova tarefa"

  if (workspace.isPending || (params.id && task.isPending)) {
    return (
      <Screen>
        <Stack.Screen options={{ title }} />
        <SkeletonList count={5} height={70} />
      </Screen>
    )
  }
  const error = workspace.error ?? (params.id ? task.error : null)
  const allowed = workspace.data && (params.id ? workspace.data.can.updateTask && task.data : workspace.data.can.createTask)
  if (error || !workspace.data || !allowed) {
    return (
      <Screen>
        <Stack.Screen options={{ title }} />
        {error ? (
          <ErrorState message={errorMessage(error)} onRetry={() => void workspace.refetch()} />
        ) : (
          <EmptyState icon="lock-closed-outline" title="Sem acesso" message="Tarefa não encontrada ou sem permissão." />
        )}
      </Screen>
    )
  }
  return <TaskForm workspace={workspace.data} task={params.id ? (task.data ?? undefined) : undefined} params={params} />
}

function initialForm({ project }: Workspace, task: TaskDetail | undefined, params: Params) {
  const stage =
    project.stages.find((s) => s.id === params.stageId) ??
    project.stages.find((s) => s.category === "TODO") ??
    project.stages.find((s) => s.category === "BACKLOG") ??
    project.stages[0]
  return {
    title: task?.title ?? "",
    description: task?.description ?? "",
    stageId: task?.stageId ?? stage?.id ?? "",
    phaseId: task?.phaseId ?? "",
    priority: task?.priority ?? "MEDIUM",
    assigneeId: task ? (task.assigneeId ?? "") : project.members.length === 1 ? project.members[0].userId : "",
    parentId: task ? (task.parentId ?? "") : (params.parentId ?? ""),
    startDate: task ? dateKey(task.startDate) : (params.startDate ?? ""),
    dueDate: task ? dateKey(task.dueDate) : (params.dueDate ?? ""),
    estimateHours: task?.estimateHours != null ? String(task.estimateHours).replace(".", ",") : "",
    progress: String(Math.round(task?.progress ?? 0)),
    isMilestone: task?.isMilestone ?? false,
    tagIds: task?.tags.map((t) => t.id) ?? [],
    customFields: (task?.customFields ?? {}) as CustomFieldValues,
  }
}

type Form = ReturnType<typeof initialForm>
type Section = "details" | "planning" | "tracking" | "properties"

const SECTION_OF: Record<string, Section> = {
  title: "details",
  description: "details",
  stageId: "planning",
  phaseId: "planning",
  priority: "planning",
  assigneeId: "planning",
  parentId: "planning",
  startDate: "planning",
  dueDate: "planning",
  estimateHours: "planning",
  progress: "tracking",
  tagIds: "tracking",
  customFields: "properties",
}

function TaskForm({ workspace, task, params }: { workspace: Workspace; task?: TaskDetail; params: Params }) {
  const toast = useToast()
  const navigation = useNavigation()
  const { project, taskDefs, taskOptions, users } = workspace
  const [initial] = useState(() => initialForm(workspace, task, params))
  const [form, setForm] = useState<Form>(initial)
  const [section, setSection] = useState<Section>("details")
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [done, setDone] = useState(false)
  const save = useRpcMutation<{ warning?: string }>(task ? "projects.updateTask" : "projects.createTask")

  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(initial), [form, initial])
  usePreventRemove(dirty && !done, ({ data }) => {
    Alert.alert("Descartar alterações?", "As alterações feitas nesta tarefa serão perdidas.", [
      { text: "Continuar editando", style: "cancel" },
      { text: "Descartar", style: "destructive", onPress: () => navigation.dispatch(data.action) },
    ])
  })
  // Navigating waits for the render that releases the discard guard.
  useEffect(() => {
    if (done) router.back()
  }, [done])

  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    if (errors[key]) setErrors(({ [key]: _gone, ...others }) => others)
  }
  const isDone = project.stages.find((s) => s.id === form.stageId)?.category === "DONE"

  const submit = () => {
    const found: Record<string, string> = {}
    if (!form.title.trim()) found.title = "Título é obrigatório"
    if (!form.stageId) found.stageId = "Selecione a etapa"
    if (form.startDate && form.dueDate && form.dueDate < form.startDate) found.dueDate = "Prazo deve ser igual ou posterior ao início"
    if (taskDefs.some((d) => d.required && (d.type === "CHECKBOX" ? form.customFields[d.id] !== true : d.type !== "BOOLEAN" && isEmptyValue(form.customFields[d.id])))) {
      found.customFields = "Preencha as propriedades obrigatórias"
    }
    setErrors(found)
    const first = Object.keys(found)[0]
    if (first) {
      setSection(SECTION_OF[first] ?? "details")
      return toast("Verifique os campos destacados", "error")
    }
    const input = {
      ...form,
      estimateHours: form.estimateHours.trim() ? parseDecimal(form.estimateHours) : null,
      progress: isDone ? 100 : Math.min(100, Number(form.progress) || 0),
    }
    save.mutate(task ? [project.id, task.id, input] : [project.id, input], {
      onSuccess: (r) => {
        toast(r?.warning ?? (task ? "Tarefa atualizada" : "Tarefa criada"))
        setDone(true)
      },
      onError: (err) => {
        if (err instanceof ApiError && Object.keys(err.fieldErrors).length) {
          setErrors(Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k, Array.isArray(v) ? v[0] : String(v)])))
        }
        toast(errorMessage(err), "error")
      },
    })
  }

  const excluded = task ? descendantIds(taskOptions.tasks, task.id).add(task.id) : new Set<string>()
  const select = (label: string, key: "stageId" | "phaseId" | "priority" | "assigneeId" | "parentId", options: { id: string; name: string; color?: string }[], empty?: string) => (
    <PickerField
      label={label}
      options={options}
      value={form[key] ? [form[key]] : []}
      onChange={(ids) => set(key, (ids[0] ?? "") as Form[typeof key])}
      placeholder={empty}
      clearable={!!empty}
      error={errors[key]}
    />
  )
  const date = (label: string, key: "startDate" | "dueDate") => (
    <Row style={{ alignItems: "flex-end" }}>
      <View style={{ flex: 1 }}>
        <DateField label={label} value={form[key]} onChange={(v) => set(key, v)} error={errors[key]} />
      </View>
      {form[key] ? <IconButton icon="close-circle-outline" label={`Limpar ${label}`} onPress={() => set(key, "")} /> : null}
    </Row>
  )

  const sections: [Section, string][] = [
    ["details", "Detalhes"],
    ["planning", "Planejamento"],
    ["tracking", "Acompanhamento"],
    ...(taskDefs.length ? [["properties", "Propriedades"] as [Section, string]] : []),
  ]

  return (
    <>
      <Stack.Screen options={{ title: task ? `Editar ${taskKey(project.code, task.number)}` : "Nova tarefa" }} />
      <Screen keyboard>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
          {sections.map(([key, label]) => (
            <Chip
              key={key}
              label={label}
              selected={section === key}
              icon={Object.keys(errors).some((e) => SECTION_OF[e] === key) ? "alert-circle" : undefined}
              onPress={() => setSection(key)}
            />
          ))}
        </ScrollView>
        <Card>
          {section === "details" ? (
            <>
              <TextField label="O que precisa ser feito" value={form.title} onChangeText={(t) => set("title", t)} error={errors.title} required />
              <TextField label="Descrição / critérios de aceite" value={form.description} onChangeText={(t) => set("description", t)} multiline error={errors.description} />
            </>
          ) : null}
          {section === "planning" ? (
            <>
              {select("Etapa", "stageId", project.stages.map((s) => ({ id: s.id, name: s.name, color: s.color })))}
              {project.phases.length ? (
                select("Fase", "phaseId", project.phases.map((p) => ({ id: p.id, name: p.name, color: p.color })), "Sem fase")
              ) : (
                <FieldMessage text="Defina fases nas configurações do projeto." />
              )}
              {select("Prioridade", "priority", priorityOptions)}
              {select("Responsável", "assigneeId", project.members.map((m) => ({ id: m.userId, name: m.name })), "Sem responsável")}
              {select(
                "Tarefa pai (EAP)",
                "parentId",
                taskOptions.tasks.filter((t) => !excluded.has(t.id)).map((t) => ({ id: t.id, name: `${taskKey(project.code, t.number)} ${t.title}` })),
                "Nenhuma (tarefa principal)"
              )}
              {date("Início", "startDate")}
              {date("Prazo", "dueDate")}
              <TextField
                label="Estimativa (horas)"
                value={form.estimateHours}
                onChangeText={(t) => set("estimateHours", t)}
                keyboardType="decimal-pad"
                error={errors.estimateHours}
              />
            </>
          ) : null}
          {section === "tracking" ? (
            <>
              <PickerField label="Tags" multiple options={taskOptions.tags} value={form.tagIds} onChange={(ids) => set("tagIds", ids)} placeholder="Sem tags" />
              <TextField
                label="Progresso (%)"
                value={isDone ? "100" : form.progress}
                onChangeText={(t) => set("progress", t.replace(/\D/g, ""))}
                keyboardType="number-pad"
                editable={!isDone}
                error={errors.progress}
              />
              <SwitchRow
                label="Marco (milestone)"
                description="Entrega-chave; aparece em destaque no cronograma."
                value={form.isMilestone}
                onChange={(v) => set("isMilestone", v)}
              />
            </>
          ) : null}
          {section === "properties" ? (
            <>
              <CustomFieldInputs
                defs={taskDefs}
                values={form.customFields}
                users={users}
                onChange={(fieldId, value) => set("customFields", { ...form.customFields, [fieldId]: value })}
              />
              {errors.customFields ? <FieldMessage error text={errors.customFields} /> : null}
            </>
          ) : null}
        </Card>
        <Button title={task ? "Salvar alterações" : "Criar tarefa"} onPress={submit} loading={save.isPending} />
      </Screen>
    </>
  )
}
