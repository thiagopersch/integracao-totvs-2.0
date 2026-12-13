/** The task table: WBS tree or a sorted column, and bulk delete. */
import { router } from "expo-router"
import { useState } from "react"
import { Alert, ScrollView, View } from "react-native"

import { errorMessage } from "@/api/client"
import { useRpcMutation } from "@/api/rpc"
import { useToast } from "@/components/toast"
import { Button, Chip, Muted, Row } from "@/components/ui"
import { spacing } from "@/theme/theme"

import { formatFieldValue } from "./fields"
import { PRIORITY_RANK, buildTaskTree } from "./shared"
import { TaskCard } from "./task-card"
import type { MenuTask } from "./task-menu"
import type { TaskRow, Workspace } from "./types"

const PAGE = 50

export function TaskList({ workspace, tasks, onMenu }: { workspace: Workspace; tasks: TaskRow[]; onMenu: (task: MenuTask) => void }) {
  const { project, can, today, taskDefs, users } = workspace
  const toast = useToast()
  const [sort, setSort] = useState<{ field: string; direction: 1 | -1 } | null>(null)
  const [selection, setSelection] = useState<string[] | null>(null)
  const [limit, setLimit] = useState(PAGE)
  const bulkDelete = useRpcMutation<{ deletedCount: number; blocked?: { id: string; reasons: string }[] }>("projects.bulkDeleteTasks")
  const listDefs = taskDefs.filter((d) => d.showInList)

  const columns: [string, string, (t: TaskRow) => string | number | null][] = [
    ["number", "Código", (t) => t.number],
    ["title", "Tarefa", (t) => t.title.toLocaleLowerCase("pt-BR")],
    ["stage", "Etapa", (t) => project.stages.findIndex((s) => s.id === t.stageId)],
    ["phase", "Fase", (t) => (t.phaseId ? project.phases.findIndex((p) => p.id === t.phaseId) : null)],
    ["priority", "Prioridade", (t) => -PRIORITY_RANK[t.priority]],
    ["assignee", "Responsável", (t) => t.assignee?.name.toLocaleLowerCase("pt-BR") ?? null],
    ["startDate", "Início", (t) => t.startDate],
    ["dueDate", "Prazo", (t) => t.dueDate],
    ["progress", "Progresso", (t) => (t.status === "DONE" ? 100 : t.progress)],
    ["loggedMinutes", "Horas", (t) => t.loggedMinutes],
    ...listDefs.map((d): [string, string, (t: TaskRow) => string | number | null] => [
      `cf_${d.id}`,
      d.label,
      (t) => {
        const raw = t.customFields[d.id]
        if (d.type === "NUMBER" || d.type === "CURRENCY") return raw == null ? null : Number(raw)
        if (d.type === "DATE" || d.type === "DATETIME" || d.type === "TIME") return raw == null ? null : String(raw)
        return formatFieldValue(d, raw, users).toLocaleLowerCase("pt-BR") || null
      },
    ]),
  ]

  const column = columns.find(([field]) => field === sort?.field)
  const rows = column
    ? [...tasks]
        .sort((a, b) => {
          const va = column[2](a)
          const vb = column[2](b)
          // Empty values go last in either direction.
          if (va === null || vb === null) return va === vb ? 0 : va === null ? 1 : -1
          const order = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "pt-BR")
          return order * (sort?.direction ?? 1)
        })
        .map((task) => ({ task, depth: 0 }))
    : buildTaskTree(tasks)

  const selecting = selection !== null
  const toggle = (id: string) => setSelection((ids) => (ids?.includes(id) ? ids.filter((x) => x !== id) : [...(ids ?? []), id]))

  const confirmBulkDelete = () =>
    Alert.alert("Excluir tarefas", `Excluir ${selection?.length} tarefa(s)? Tarefas com subtarefas ou demandas vinculadas não podem ser excluídas.`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: () =>
          bulkDelete.mutate([project.id, selection ?? []], {
            onSuccess: (result) => {
              toast(`${result.deletedCount} tarefa(s) excluída(s)`)
              if (result.blocked?.length) Alert.alert("Não excluídas", result.blocked.map((b) => b.reasons).join("\n"))
              setSelection(null)
            },
            onError: (err) => toast(errorMessage(err), "error"),
          }),
      },
    ])

  return (
    <View style={{ gap: spacing.sm }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
        <Chip label="Hierarquia" selected={!sort} onPress={() => setSort(null)} />
        {columns.map(([field, label]) => {
          const active = sort?.field === field
          return (
            <Chip
              key={field}
              label={active ? `${label} ${sort.direction === 1 ? "↑" : "↓"}` : label}
              selected={active}
              onPress={() => setSort({ field, direction: active && sort.direction === 1 ? -1 : 1 })}
            />
          )
        })}
      </ScrollView>
      <Muted>
        {tasks.length === 1 ? "1 tarefa" : `${tasks.length} tarefas`}
        {can.deleteTask && !selecting && tasks.length ? " · segure para selecionar" : ""}
      </Muted>
      {selecting ? (
        <Row wrap>
          <Button title="Cancelar" variant="ghost" compact onPress={() => setSelection(null)} />
          <Button title="Selecionar todas" variant="secondary" compact onPress={() => setSelection(tasks.map((t) => t.id))} />
          <Button
            title={`Excluir (${selection.length})`}
            variant="danger"
            compact
            disabled={!selection.length}
            loading={bulkDelete.isPending}
            onPress={confirmBulkDelete}
          />
        </Row>
      ) : null}
      {rows.slice(0, limit).map(({ task, depth }) => (
        <TaskCard
          key={task.id}
          task={task}
          code={project.code}
          today={today}
          depth={depth}
          stage={project.stages.find((s) => s.id === task.stageId)}
          selected={selection?.includes(task.id)}
          onPress={() =>
            selecting ? toggle(task.id) : router.push({ pathname: "/projects/task", params: { projectId: project.id, id: task.id } })
          }
          onLongPress={can.deleteTask ? () => toggle(task.id) : undefined}
          onMenu={selecting ? undefined : () => onMenu(task)}
        />
      ))}
      {rows.length > limit ? <Button title="Mostrar mais" variant="ghost" onPress={() => setLimit((n) => n + PAGE)} /> : null}
    </View>
  )
}
