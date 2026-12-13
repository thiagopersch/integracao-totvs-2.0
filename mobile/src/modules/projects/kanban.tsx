/** The board: one stage at a time (chips are the columns), with WIP limits, quick add and swimlanes. */
import { router } from "expo-router"
import { useState } from "react"
import { ScrollView, View } from "react-native"

import { errorMessage } from "@/api/client"
import { useRpcMutation } from "@/api/rpc"
import { useToast } from "@/components/toast"
import { Button, Chip, Muted, Row, TextField } from "@/components/ui"
import { PRIORITY_LABELS } from "@/lib/labels"
import { spacing } from "@/theme/theme"

import { TaskCard } from "./task-card"
import type { MenuTask } from "./task-menu"
import type { TaskRow, Workspace } from "./types"

const PAGE = 50

export function Kanban({
  workspace,
  tasks,
  filters,
  onMenu,
}: {
  workspace: Workspace
  tasks: TaskRow[]
  filters: Record<string, string>
  onMenu: (task: MenuTask) => void
}) {
  const { project, can, today } = workspace
  const toast = useToast()
  const quick = useRpcMutation("projects.quickCreateTask")
  const [title, setTitle] = useState("")
  const [limit, setLimit] = useState(PAGE)
  const wanted = filters.stage ? filters.stage.split(",") : null
  // Same columns as the web: the stage filter, else every stage but cancelled (unless asked).
  const stages = project.stages.filter((s) => (wanted ? wanted.includes(s.id) : s.category !== "CANCELLED" || filters.cancelled === "1"))
  const [picked, setPicked] = useState<string | null>(null)
  const stage = stages.find((s) => s.id === picked) ?? stages.find((s) => s.category === "IN_PROGRESS") ?? stages[0]
  if (!stage) return <Muted>Nenhuma etapa para mostrar.</Muted>

  const inColumn = tasks.filter((t) => t.stageId === stage.id)
  const wipFull = !!stage.wipLimit && !!project.settings.wipEnforced && inColumn.length >= stage.wipLimit
  const lanes: { key: string; label: string; rows: TaskRow[] }[] =
    filters.swimlane === "priority"
      ? (["URGENT", "HIGH", "MEDIUM", "LOW"] as const).map((p) => ({
          key: p,
          label: `Prioridade ${PRIORITY_LABELS[p]}`,
          rows: inColumn.filter((t) => t.priority === p),
        }))
      : filters.swimlane === "assignee"
        ? [...new Map(inColumn.map((t) => [t.assigneeId ?? "none", t.assignee?.name ?? "Sem responsável"]))].map(([key, label]) => ({
            key,
            label,
            rows: inColumn.filter((t) => (t.assigneeId ?? "none") === key),
          }))
        : [{ key: "all", label: "", rows: inColumn.slice(0, limit) }]

  const add = () => {
    const value = title.trim()
    if (!value) return
    quick.mutate([project.id, { title: value, stageId: stage.id }], {
      onSuccess: () => setTitle(""),
      onError: (err) => toast(errorMessage(err), "error"),
    })
  }

  return (
    <View style={{ gap: spacing.md }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
        {stages.map((s) => {
          const count = tasks.filter((t) => t.stageId === s.id).length
          return (
            <Chip
              key={s.id}
              label={`${s.name} ${count}${s.wipLimit ? `/${s.wipLimit}` : ""}`}
              color={s.wipLimit && count > s.wipLimit ? "#ef4444" : s.color}
              selected={s.id === stage.id}
              onPress={() => {
                setPicked(s.id)
                setLimit(PAGE)
              }}
            />
          )
        })}
      </ScrollView>
      {can.createTask ? (
        wipFull ? (
          <Muted>Limite WIP atingido nesta etapa.</Muted>
        ) : (
          <Row>
            <View style={{ flex: 1 }}>
              <TextField placeholder="Título da tarefa" value={title} onChangeText={setTitle} onSubmitEditing={add} returnKeyType="done" />
            </View>
            <Button title="Adicionar" compact variant="secondary" loading={quick.isPending} disabled={!title.trim()} onPress={add} />
          </Row>
        )
      ) : null}
      {!inColumn.length ? <Muted>Nenhuma tarefa nesta etapa.</Muted> : null}
      {lanes.map((lane) =>
        lane.rows.length ? (
          <View key={lane.key} style={{ gap: spacing.sm }}>
            {lane.label ? <Muted style={{ fontWeight: "700" }}>{lane.label}</Muted> : null}
            {lane.rows.map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                code={project.code}
                today={today}
                onPress={() => router.push({ pathname: "/projects/task", params: { projectId: project.id, id: task.id } })}
                onLongPress={() => onMenu(task)}
                onMenu={() => onMenu(task)}
              />
            ))}
          </View>
        ) : null
      )}
      {!filters.swimlane && inColumn.length > limit ? (
        <Button title="Mostrar mais" variant="ghost" onPress={() => setLimit((n) => n + PAGE)} />
      ) : null}
    </View>
  )
}
