/** The task's right-click menu: priority, assignee, stage, phase, subtask, hours and delete. */
import { router } from "expo-router"
import { useState } from "react"
import { Alert } from "react-native"

import { errorMessage } from "@/api/client"
import { useRpcMutation } from "@/api/rpc"
import { useToast } from "@/components/toast"
import { PRIORITY_COLORS, PRIORITY_LABELS } from "@/lib/labels"

import { ActionSheet, type Action } from "./action-sheet"
import { logHours, type LogTask } from "./log-hours"
import { STAGE_CATEGORY_LABELS } from "./shared"
import type { Workspace } from "./types"

export type MenuTask = LogTask & {
  id: string
  title: string
  priority: keyof typeof PRIORITY_LABELS
  stageId: string | null
  phaseId: string | null
}

type Page = "main" | "priority" | "assignee" | "stage" | "phase"

export function useTaskMenu({ project, can }: Workspace) {
  const toast = useToast()
  const [menu, setMenu] = useState<{ task: MenuTask; page: Page } | null>(null)
  const patch = useRpcMutation("projects.patchTask")
  const move = useRpcMutation<{ warning?: string }>("projects.moveTask")
  const remove = useRpcMutation("projects.deleteTask")
  const fail = (err: unknown) => toast(errorMessage(err), "error")
  const logTime = can.createDemand && !!project.client

  const change = (task: MenuTask, data: Record<string, unknown>, done: string) =>
    patch.mutate([project.id, task.id, data], { onSuccess: () => toast(done), onError: fail })

  function actions(task: MenuTask, page: Page): Action[] {
    const sub = (label: string, icon: Action["icon"], to: Page): Action => ({
      label,
      icon,
      keepOpen: true,
      onPress: () => setMenu({ task, page: to }),
    })
    if (page === "priority") {
      return (["URGENT", "HIGH", "MEDIUM", "LOW"] as const).map((p) => ({
        label: PRIORITY_LABELS[p],
        color: PRIORITY_COLORS[p],
        selected: task.priority === p,
        onPress: () => change(task, { priority: p }, `Prioridade: ${PRIORITY_LABELS[p]}`),
      }))
    }
    if (page === "assignee") {
      return [
        {
          label: "Sem responsável",
          selected: !task.assigneeId,
          onPress: () => change(task, { assigneeId: null }, "Responsável removido"),
        },
        ...project.members.map((m) => ({
          label: m.name,
          selected: task.assigneeId === m.userId,
          onPress: () => change(task, { assigneeId: m.userId }, `Responsável: ${m.name}`),
        })),
      ]
    }
    if (page === "stage") {
      return project.stages.map((s) => ({
        label: STAGE_CATEGORY_LABELS[s.category] === s.name ? s.name : `${s.name} — ${STAGE_CATEGORY_LABELS[s.category]}`,
        color: s.color,
        selected: task.stageId === s.id,
        onPress: () =>
          move.mutate([project.id, task.id, { stageId: s.id }], {
            onSuccess: (r) => toast(r.warning ?? `Movida para ${s.name}`),
            onError: fail,
          }),
      }))
    }
    if (page === "phase") {
      return [
        { label: "Sem fase", selected: !task.phaseId, onPress: () => change(task, { phaseId: null }, "Fase removida") },
        ...project.phases.map((ph) => ({
          label: ph.name,
          color: ph.color,
          selected: task.phaseId === ph.id,
          onPress: () => change(task, { phaseId: ph.id }, `Fase: ${ph.name}`),
        })),
      ]
    }
    const list: Action[] = [
      {
        label: "Abrir",
        icon: "folder-open-outline",
        onPress: () => router.push({ pathname: "/projects/task", params: { projectId: project.id, id: task.id } }),
      },
    ]
    if (can.updateTask) {
      list.push(sub("Prioridade", "flag-outline", "priority"), sub("Responsável", "person-outline", "assignee"), sub("Etapa / status", "git-network-outline", "stage"))
      if (project.phases.length) list.push(sub("Fase", "layers-outline", "phase"))
    }
    if (can.createTask) {
      list.push({
        label: "Nova subtarefa",
        icon: "add",
        onPress: () => router.push({ pathname: "/projects/task-form", params: { projectId: project.id, parentId: task.id } }),
      })
    }
    if (logTime) list.push({ label: "Apontar horas", icon: "time-outline", onPress: () => logHours(project, task) })
    if (can.deleteTask) {
      list.push({
        label: "Excluir tarefa",
        icon: "trash-outline",
        destructive: true,
        onPress: () =>
          Alert.alert("Excluir tarefa", `Excluir "${task.title}"? Tarefas com subtarefas ou demandas vinculadas não podem ser excluídas.`, [
            { text: "Cancelar", style: "cancel" },
            {
              text: "Excluir",
              style: "destructive",
              onPress: () => remove.mutate([project.id, task.id], { onSuccess: () => toast("Tarefa excluída"), onError: fail }),
            },
          ]),
      })
    }
    return list
  }

  const titles: Record<Page, string> = { main: "", priority: "Prioridade", assignee: "Responsável", stage: "Etapa / status", phase: "Fase" }
  return {
    open: (task: MenuTask) => setMenu({ task, page: "main" }),
    element: (
      <ActionSheet
        visible={!!menu}
        title={menu ? titles[menu.page] || menu.task.title : ""}
        onClose={() => setMenu(null)}
        actions={menu ? actions(menu.task, menu.page) : []}
      />
    ),
  }
}
