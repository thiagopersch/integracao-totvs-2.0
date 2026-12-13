/** Cronograma: the web's Gantt as a list by phase, each task with its bar on the project's span. */
import { router } from "expo-router"
import { useState } from "react"
import { Pressable, Text, View } from "react-native"

import { Button, IconButton, Muted, Row } from "@/components/ui"
import { formatDate } from "@/lib/format"
import { font, spacing, useTheme } from "@/theme/theme"

import { RescheduleSheet } from "./reschedule-sheet"
import { buildTaskTree, dateKey, taskKey } from "./shared"
import type { TaskRow, Workspace } from "./types"

const PAGE = 80
const time = (key: string) => new Date(`${key}T00:00:00Z`).getTime()

export function Schedule({ workspace, tasks }: { workspace: Workspace; tasks: TaskRow[] }) {
  const { colors } = useTheme()
  const { project, can, today } = workspace
  const [editing, setEditing] = useState<TaskRow | null>(null)
  const [limit, setLimit] = useState(PAGE)

  const keys = [
    ...tasks.flatMap((t) => [dateKey(t.startDate), dateKey(t.dueDate)]),
    ...project.phases.flatMap((p) => [dateKey(p.startDate), dateKey(p.endDate)]),
    dateKey(project.plannedEndDate),
  ].filter(Boolean)
  const from = keys.length ? Math.min(...keys.map(time)) : time(today)
  const to = keys.length ? Math.max(...keys.map(time)) : time(today)
  const span = Math.max(to - from, 86_400_000)
  const at = (value: number) => Math.max(0, Math.min(100, ((value - from) / span) * 100))

  const groups = [
    ...project.phases.map((p) => ({ id: p.id as string | null, name: p.name, color: p.color, start: dateKey(p.startDate), end: dateKey(p.endDate) })),
    { id: null, name: project.phases.length ? "Sem fase" : "Tarefas", color: colors.muted, start: "", end: "" },
  ]
  let shown = 0

  return (
    <View style={{ gap: spacing.md }}>
      <Muted>
        {keys.length ? `${formatDate(new Date(from).toISOString().slice(0, 10))} → ${formatDate(new Date(to).toISOString().slice(0, 10))}` : "Sem datas"}
        {project.plannedEndDate ? ` · término previsto ${formatDate(dateKey(project.plannedEndDate))}` : ""}
      </Muted>
      {groups.map((group) => {
        const rows = buildTaskTree(tasks.filter((t) => (t.phaseId ?? null) === group.id))
        if (!rows.length) return null
        const visible = rows.slice(0, Math.max(0, limit - shown))
        shown += visible.length
        return (
          <View key={group.id ?? "none"} style={{ gap: spacing.sm }}>
            <Row>
              <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: group.color }} />
              <Text style={[font.heading, { color: colors.text, flex: 1 }]}>{group.name}</Text>
              {group.start || group.end ? (
                <Muted style={{ fontSize: 12 }}>
                  {group.start ? formatDate(group.start) : "?"} → {group.end ? formatDate(group.end) : "?"}
                </Muted>
              ) : null}
            </Row>
            {visible.map(({ task, depth }) => {
              const start = dateKey(task.startDate) || dateKey(task.dueDate)
              const end = dateKey(task.dueDate) || dateKey(task.startDate)
              const stage = project.stages.find((s) => s.id === task.stageId)
              const late = !!task.dueDate && dateKey(task.dueDate) < today && task.status !== "DONE" && task.status !== "CANCELLED"
              return (
                <Row key={task.id} style={{ marginLeft: Math.min(depth, 4) * spacing.md, alignItems: "flex-start" }}>
                  <Pressable
                    style={{ flex: 1, gap: 4 }}
                    onPress={() => router.push({ pathname: "/projects/task", params: { projectId: project.id, id: task.id } })}
                  >
                    <Text style={[font.body, { color: colors.text }]} numberOfLines={2}>
                      {task.isMilestone ? "◆ " : ""}
                      <Text style={[font.tiny, { color: colors.muted }]}>{taskKey(project.code, task.number)} </Text>
                      {task.title}
                    </Text>
                    <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.skeleton }}>
                      {start ? (
                        <View
                          style={{
                            position: "absolute",
                            left: `${Math.min(at(time(start)), 98)}%`,
                            width: `${Math.max(2, at(time(end)) - at(time(start)))}%`,
                            height: 8,
                            borderRadius: 4,
                            backgroundColor: late ? colors.error : (stage?.color ?? colors.primary),
                          }}
                        />
                      ) : null}
                      <View style={{ position: "absolute", left: `${at(time(today))}%`, width: 1, height: 8, backgroundColor: colors.error }} />
                    </View>
                    <Muted style={{ fontSize: 12 }}>
                      {start ? `${formatDate(start)} → ${formatDate(end)}` : "Sem datas"}
                      {task.predecessors?.length ? ` · depende de ${task.predecessors.length}` : ""}
                    </Muted>
                  </Pressable>
                  {can.updateTask ? (
                    <IconButton icon="calendar-outline" label={`Reagendar ${task.title}`} onPress={() => setEditing(task)} />
                  ) : null}
                </Row>
              )
            })}
          </View>
        )
      })}
      {!tasks.length ? <Muted>Nenhuma tarefa para mostrar.</Muted> : null}
      {tasks.length > limit ? <Button title="Mostrar mais" variant="ghost" onPress={() => setLimit((n) => n + PAGE)} /> : null}
      {editing ? <RescheduleSheet projectId={project.id} task={editing} onClose={() => setEditing(null)} /> : null}
    </View>
  )
}
