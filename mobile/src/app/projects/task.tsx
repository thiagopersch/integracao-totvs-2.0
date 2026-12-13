/** Task detail: properties edited in place, description, subtasks, checklist, dependencies, hours, comments. */
import { router, Stack, useLocalSearchParams } from "expo-router"
import { useState } from "react"
import { Alert, Pressable, Text, View } from "react-native"

import { errorMessage } from "@/api/client"
import { useRpc, useRpcMutation } from "@/api/rpc"
import { DateField } from "@/components/datetime"
import { PickerField, type PickerOption } from "@/components/picker"
import { useToast } from "@/components/toast"
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  InfoRow,
  Muted,
  Row,
  Screen,
  SectionTitle,
  SkeletonList,
  SwitchRow,
  TextField,
} from "@/components/ui"
import { formatDate, parseDecimal } from "@/lib/format"
import { Markdown } from "@/modules/assistant/markdown"
import { Checklist } from "@/modules/projects/checklist"
import { formatFieldValue } from "@/modules/projects/fields"
import { logHours } from "@/modules/projects/log-hours"
import { dateKey, hours, isAutoProgress, priorityOptions, taskKey } from "@/modules/projects/shared"
import type { TaskDetail, Workspace } from "@/modules/projects/types"
import { font, spacing, useTheme } from "@/theme/theme"

export default function TaskScreen() {
  const { projectId, id } = useLocalSearchParams<{ projectId: string; id: string }>()
  const workspace = useRpc<Workspace | null>("projects.workspace", [projectId])
  const task = useRpc<TaskDetail | null>("projects.task", [projectId, id])
  const [refreshing, setRefreshing] = useState(false)

  if (workspace.isPending || task.isPending) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Tarefa" }} />
        <SkeletonList count={4} height={90} />
      </Screen>
    )
  }
  const error = workspace.error ?? task.error
  if (error || !workspace.data || !task.data) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Tarefa" }} />
        {error ? (
          <ErrorState message={errorMessage(error)} onRetry={() => void (workspace.refetch(), task.refetch())} />
        ) : (
          <EmptyState icon="checkbox-outline" title="Tarefa não encontrada" message="Ela pode ter sido excluída." />
        )}
      </Screen>
    )
  }
  const refresh = async () => {
    setRefreshing(true)
    await Promise.all([workspace.refetch(), task.refetch()])
    setRefreshing(false)
  }
  return <Detail key={task.data.id} workspace={workspace.data} task={task.data} refreshing={refreshing} onRefresh={refresh} />
}

function Detail({
  workspace,
  task,
  refreshing,
  onRefresh,
}: {
  workspace: Workspace
  task: TaskDetail
  refreshing: boolean
  onRefresh: () => void
}) {
  const { colors } = useTheme()
  const toast = useToast()
  const { project, can, taskDefs, users, taskOptions, currentUserId } = workspace
  const readOnly = !can.updateTask
  const patch = useRpcMutation<{ warning?: string }>("projects.patchTask")
  const move = useRpcMutation<{ warning?: string }>("projects.moveTask")
  const remove = useRpcMutation("projects.deleteTask")
  const quick = useRpcMutation("projects.quickCreateTask")
  const addDependency = useRpcMutation("projects.addDependency")
  const removeDependency = useRpcMutation("projects.removeDependency")
  const addComment = useRpcMutation("projects.addComment")
  const deleteComment = useRpcMutation("projects.deleteComment")
  // Drafts of the typed fields; null shows the stored value.
  const [titleDraft, setTitle] = useState<string | null>(null)
  const [estimateDraft, setEstimate] = useState<string | null>(null)
  const [progressDraft, setProgress] = useState<string | null>(null)
  const title = titleDraft ?? task.title
  const estimate = estimateDraft ?? (task.estimateHours != null ? String(task.estimateHours).replace(".", ",") : "")
  const progress = progressDraft ?? String(Math.round(task.progress))
  const [description, setDescription] = useState<string | null>(null)
  const [subtask, setSubtask] = useState("")
  const [comment, setComment] = useState("")
  const fail = (err: unknown) => toast(errorMessage(err), "error")

  const save = (data: Record<string, unknown>, done?: string, after?: () => void) =>
    patch.mutate([project.id, task.id, data], {
      onSuccess: (r) => {
        after?.()
        const message = r?.warning ?? done
        if (message) toast(message)
      },
      onError: fail,
    })

  const auto = isAutoProgress(task)
  const logged = task.loggedMinutes / 60
  const exceeded = !!task.estimateHours && logged > task.estimateHours
  const open = (id: string) => router.push({ pathname: "/projects/task", params: { projectId: project.id, id } })
  const taken = new Set([task.id, ...task.predecessors.map((p) => p.predecessorId)])

  const select = (label: string, options: PickerOption[], value: string | null, onSelect: (id: string) => void, empty?: string) => (
    <PickerField
      label={label}
      options={options}
      value={value ? [value] : []}
      onChange={(ids) => {
        if ((ids[0] ?? "") !== (value ?? "")) onSelect(ids[0] ?? "")
      }}
      placeholder={empty}
      clearable={!!empty}
      disabled={readOnly}
    />
  )
  const date = (label: string, key: "startDate" | "dueDate") => (
    <Row style={{ alignItems: "flex-end" }}>
      <View style={{ flex: 1 }}>
        <DateField label={label} value={dateKey(task[key])} onChange={(v) => save({ [key]: v || null })} disabled={readOnly} />
      </View>
      {task[key] && !readOnly ? <IconButton icon="close-circle-outline" label={`Limpar ${label}`} onPress={() => save({ [key]: null })} /> : null}
    </Row>
  )

  const confirmDelete = () =>
    Alert.alert("Excluir tarefa", "Excluir esta tarefa? Tarefas com subtarefas ou demandas vinculadas não podem ser excluídas.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: () =>
          remove.mutate([project.id, task.id], {
            onSuccess: () => {
              toast("Tarefa excluída")
              router.back()
            },
            onError: fail,
          }),
      },
    ])

  const addSubtask = () => {
    const value = subtask.trim()
    if (!value) return
    quick.mutate([project.id, { title: value, parentId: task.id, stageId: task.stageId ?? undefined }], {
      onSuccess: () => {
        setSubtask("")
        toast("Subtarefa criada")
      },
      onError: fail,
    })
  }

  return (
    <>
      <Stack.Screen options={{ title: taskKey(project.code, task.number) }} />
      <Screen refreshing={refreshing} onRefresh={onRefresh} keyboard>
        {task.parent ? (
          <Pressable onPress={() => open(task.parent!.id)}>
            <Muted>
              ↳ Subtarefa de {taskKey(project.code, task.parent.number)} {task.parent.title}
            </Muted>
          </Pressable>
        ) : null}
        <TextField
          label="Título"
          value={title}
          onChangeText={setTitle}
          editable={!readOnly}
          multiline
          onBlur={() => {
            const value = title.trim()
            if (!value || value === task.title) setTitle(null)
            else save({ title: value }, undefined, () => setTitle(null))
          }}
        />
        <Row wrap>
          {can.createDemand && project.client ? (
            <Button title="Apontar horas" compact icon="time-outline" onPress={() => logHours(project, task)} />
          ) : null}
          {can.updateTask ? (
            <Button
              title="Editar"
              compact
              variant="secondary"
              icon="pencil-outline"
              onPress={() => router.push({ pathname: "/projects/task-form", params: { projectId: project.id, id: task.id } })}
            />
          ) : null}
          {can.deleteTask ? <Button title="Excluir" compact variant="danger" icon="trash-outline" onPress={confirmDelete} /> : null}
        </Row>

        <Card>
          {select(
            "Etapa",
            project.stages.map((s) => ({ id: s.id, name: s.name, color: s.color })),
            task.stageId,
            (stageId) =>
              move.mutate([project.id, task.id, { stageId }], {
                onSuccess: (r) => r?.warning && toast(r.warning),
                onError: fail,
              })
          )}
          {select("Responsável", project.members.map((m) => ({ id: m.userId, name: m.name })), task.assigneeId, (v) => save({ assigneeId: v || null }), "Sem responsável")}
          {select("Prioridade", priorityOptions, task.priority, (v) => v && save({ priority: v }))}
          {project.phases.length ? (
            select("Fase", project.phases.map((p) => ({ id: p.id, name: p.name, color: p.color })), task.phaseId, (v) => save({ phaseId: v || null }), "Sem fase")
          ) : can.updateProject ? (
            <InfoRow label="Fase">
              <Pressable onPress={() => router.push({ pathname: "/projects/form", params: { id: project.id } })}>
                <Text style={[font.body, { color: colors.primary }]}>Sem fases · Cadastrar</Text>
              </Pressable>
            </InfoRow>
          ) : null}
          {date("Início", "startDate")}
          {date("Prazo", "dueDate")}
          <TextField
            label="Estimativa (horas)"
            value={estimate}
            onChangeText={setEstimate}
            keyboardType="decimal-pad"
            editable={!readOnly}
            placeholder="Sem estimativa"
            onBlur={() => {
              const value = estimate.trim() ? parseDecimal(estimate) : null
              if (value === task.estimateHours) setEstimate(null)
              else save({ estimateHours: value }, undefined, () => setEstimate(null))
            }}
          />
          <Muted style={exceeded ? { color: colors.error, fontWeight: "700" } : undefined}>{hours(logged)} apontadas</Muted>
          {auto || readOnly || task.status === "DONE" ? (
            <InfoRow label="Progresso">
              {`${task.status === "DONE" ? 100 : Math.round(task.progress)}%${auto ? " · automático (checklist, subtarefas, dependências e horas)" : ""}`}
            </InfoRow>
          ) : (
            <TextField
              label="Progresso (%)"
              value={progress}
              onChangeText={(t) => setProgress(t.replace(/\D/g, ""))}
              keyboardType="number-pad"
              onBlur={() => {
                const value = Math.min(100, Number(progress) || 0)
                if (value === Math.round(task.progress)) setProgress(null)
                else save({ progress: value }, undefined, () => setProgress(null))
              }}
            />
          )}
          <SwitchRow
            label="Marco"
            description="Entrega-chave; aparece em destaque no cronograma."
            value={task.isMilestone}
            onChange={(v) => !readOnly && save({ isMilestone: v })}
          />
          <PickerField
            label="Tags"
            multiple
            options={taskOptions.tags}
            value={task.tags.map((t) => t.id)}
            onChange={(tagIds) => save({ tagIds })}
            placeholder="Sem tags"
            disabled={readOnly}
          />
          {task.completedAt ? <InfoRow label="Concluída em">{formatDate(dateKey(task.completedAt))}</InfoRow> : null}
          {taskDefs.map((d) => {
            const value = formatFieldValue(d, task.customFields[d.id], users)
            return value ? (
              <InfoRow key={d.id} label={d.label}>
                {value}
              </InfoRow>
            ) : null
          })}
        </Card>

        <Card>
          <SectionTitle
            action={
              !readOnly && description === null ? (
                <Button title="Editar" compact variant="ghost" onPress={() => setDescription(task.description ?? "")} />
              ) : undefined
            }
          >
            Descrição
          </SectionTitle>
          {description !== null ? (
            <>
              <TextField value={description} onChangeText={setDescription} multiline placeholder="Adicione uma descrição, contexto, critérios de aceite…" />
              <Row>
                <Button
                  title="Salvar"
                  compact
                  loading={patch.isPending}
                  onPress={() =>
                    patch.mutate([project.id, task.id, { description: description.trim() || null }], {
                      onSuccess: () => setDescription(null),
                      onError: fail,
                    })
                  }
                />
                <Button title="Cancelar" compact variant="ghost" onPress={() => setDescription(null)} />
              </Row>
            </>
          ) : task.description ? (
            <Markdown>{task.description}</Markdown>
          ) : (
            <Muted>Sem descrição.</Muted>
          )}
        </Card>

        <Card>
          <SectionTitle>{`Subtarefas${task.children.length ? ` (${task.children.length})` : ""}`}</SectionTitle>
          {task.children.map((child) => (
            <Pressable key={child.id} onPress={() => open(child.id)} style={{ gap: 2 }}>
              <Text style={[font.body, { color: colors.text }]}>{child.title}</Text>
              <Row gap={spacing.sm}>
                {child.stage ? (
                  <View>
                    <Badge label={child.stage.name} color={child.stage.color} />
                  </View>
                ) : null}
                <Muted style={{ fontSize: 12 }}>{child.assignee?.name ?? "Sem responsável"}</Muted>
              </Row>
            </Pressable>
          ))}
          {can.createTask ? (
            <Row>
              <View style={{ flex: 1 }}>
                <TextField placeholder="Nova subtarefa" value={subtask} onChangeText={setSubtask} onSubmitEditing={addSubtask} returnKeyType="done" />
              </View>
              <Button title="Adicionar" compact variant="secondary" disabled={!subtask.trim()} loading={quick.isPending} onPress={addSubtask} />
            </Row>
          ) : null}
        </Card>

        <Card>
          <SectionTitle>Checklist</SectionTitle>
          <Checklist projectId={project.id} taskId={task.id} items={task.checklistItems} readOnly={readOnly} />
        </Card>

        <Card>
          <SectionTitle>Dependências</SectionTitle>
          <Muted>Depende de (término → início)</Muted>
          {!task.predecessors.length ? <Muted style={{ fontSize: 12 }}>Nenhuma predecessora.</Muted> : null}
          {task.predecessors.map((dep) => (
            <Row key={dep.id}>
              <Pressable style={{ flex: 1 }} onPress={() => open(dep.predecessor.id)}>
                <Text style={[font.body, { color: colors.text }]}>
                  {taskKey(project.code, dep.predecessor.number)} {dep.predecessor.title}
                </Text>
                {dep.predecessor.stage ? <Muted style={{ fontSize: 12 }}>{dep.predecessor.stage.name}</Muted> : null}
              </Pressable>
              {readOnly ? null : (
                <IconButton
                  icon="close"
                  label={`Remover dependência de ${dep.predecessor.title}`}
                  onPress={() =>
                    removeDependency.mutate([project.id, dep.id], { onSuccess: () => toast("Dependência removida"), onError: fail })
                  }
                />
              )}
            </Row>
          ))}
          {readOnly ? null : (
            <PickerField
              label="Adicionar predecessora"
              options={taskOptions.tasks
                .filter((t) => !taken.has(t.id))
                .map((t) => ({ id: t.id, name: `${taskKey(project.code, t.number)} ${t.title}` }))}
              value={[]}
              onChange={(ids) => {
                if (!ids[0]) return
                addDependency.mutate([project.id, { predecessorId: ids[0], successorId: task.id }], {
                  onSuccess: () => toast("Dependência adicionada"),
                  onError: fail,
                })
              }}
              placeholder="Selecione a tarefa"
            />
          )}
          {task.successors.length ? (
            <>
              <Muted>Bloqueia</Muted>
              {task.successors.map((dep) => (
                <Pressable key={dep.id} onPress={() => open(dep.successor.id)}>
                  <Text style={[font.body, { color: colors.text }]}>
                    {taskKey(project.code, dep.successor.number)} {dep.successor.title}
                  </Text>
                </Pressable>
              ))}
            </>
          ) : null}
        </Card>

        <Card>
          <SectionTitle>{`Horas apontadas (${hours(logged)})`}</SectionTitle>
          {!task.demands.length ? <Muted>Nenhuma hora apontada nesta tarefa.</Muted> : null}
          {task.demands.map((demand) => (
            <Pressable key={demand.id} style={{ gap: 2 }} onPress={() => router.push({ pathname: "/demand/[id]", params: { id: demand.id } })}>
              <Text style={[font.body, { color: colors.text }]}>{demand.name}</Text>
              <Muted style={{ fontSize: 12 }}>
                {formatDate(dateKey(demand.date))} · {hours(demand.durationMinutes, "minutes")} ·{" "}
                {demand.demandAnalysts
                  .map((a) => `${a.analyst.name}${a.analyst.userId === currentUserId ? " (você)" : ""}`)
                  .join(", ")}
              </Muted>
            </Pressable>
          ))}
        </Card>

        <Card>
          <SectionTitle>Comentários</SectionTitle>
          {task.comments.map((c) => (
            <View key={c.id} style={{ gap: 2 }}>
              <Row>
                <Muted style={{ flex: 1, fontSize: 12, fontWeight: "700" }}>
                  {c.user.name} · {new Date(c.createdAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                </Muted>
                {c.user.id === currentUserId || can.deleteTask ? (
                  <IconButton
                    icon="trash-outline"
                    label="Excluir comentário"
                    onPress={() =>
                      Alert.alert("Excluir comentário", "Excluir este comentário?", [
                        { text: "Cancelar", style: "cancel" },
                        {
                          text: "Excluir",
                          style: "destructive",
                          onPress: () => deleteComment.mutate([project.id, c.id], { onError: fail }),
                        },
                      ])
                    }
                  />
                ) : null}
              </Row>
              <Text style={[font.body, { color: colors.text }]} selectable>
                {c.content}
              </Text>
            </View>
          ))}
          <TextField value={comment} onChangeText={setComment} placeholder="Escreva um comentário" multiline />
          <Button
            title="Comentar"
            compact
            disabled={!comment.trim()}
            loading={addComment.isPending}
            onPress={() => addComment.mutate([project.id, task.id, comment.trim()], { onSuccess: () => setComment(""), onError: fail })}
          />
        </Card>
      </Screen>
    </>
  )
}
