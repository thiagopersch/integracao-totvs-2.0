/** Labels and pure rules of the web's lib/projects, lib/project-tasks and lib/checklist-tree. */
import { PRIORITY_COLORS, PRIORITY_LABELS, type Priority } from "@/lib/labels"

import type { TaskStatus, WorkspaceView } from "./types"

export const TASK_STATUSES: TaskStatus[] = ["BACKLOG", "TODO", "IN_PROGRESS", "IN_REVIEW", "BLOCKED", "DONE", "CANCELLED"]

export const TASK_STATUS_COLORS: Record<TaskStatus, string> = {
  BACKLOG: "#94a3b8",
  TODO: "#8b5cf6",
  IN_PROGRESS: "#3b82f6",
  IN_REVIEW: "#06b6d4",
  BLOCKED: "#ef4444",
  DONE: "#22c55e",
  CANCELLED: "#6b7280",
}

export const STAGE_CATEGORY_LABELS: Record<TaskStatus, string> = {
  BACKLOG: "Não iniciada (backlog)",
  TODO: "Não iniciada (a fazer)",
  IN_PROGRESS: "Em andamento",
  IN_REVIEW: "Em revisão",
  BLOCKED: "Bloqueada",
  DONE: "Concluída",
  CANCELLED: "Cancelada",
}

export const RISK_STATUS_LABELS = {
  OPEN: "Aberto",
  MITIGATING: "Em mitigação",
  OCCURRED: "Ocorreu",
  CLOSED: "Encerrado",
} as const
export const RISK_STATUS_COLORS = { OPEN: "#f59e0b", MITIGATING: "#3b82f6", OCCURRED: "#ef4444", CLOSED: "#6b7280" } as const
export const RISK_SCALE_COLORS: Record<number, string> = { 1: "#22c55e", 2: "#84cc16", 3: "#f59e0b", 4: "#f97316", 5: "#ef4444" }
export const RISK_SCALE_LABELS: Record<number, string> = { 1: "Muito baixo", 2: "Baixo", 3: "Médio", 4: "Alto", 5: "Muito alto" }

export function riskSeverity(probability: number, impact: number) {
  const score = probability * impact
  if (score >= 15) return { label: "Alto", color: "#ef4444" }
  if (score >= 8) return { label: "Médio", color: "#f59e0b" }
  return { label: "Baixo", color: "#22c55e" }
}

export const VIEW_LABELS: Record<WorkspaceView, string> = {
  overview: "Visão geral",
  kanban: "Kanban",
  list: "Lista",
  gantt: "Cronograma",
  calendar: "Calendário",
  dashboard: "Indicadores",
}

export const VIEW_DESCRIPTIONS: Record<WorkspaceView, string> = {
  overview: "Termo de abertura, equipe, fases, marcos, riscos e propriedades.",
  kanban: "Quadro por etapas do fluxo, com limite WIP.",
  list: "Hierarquia de tarefas, ordenação e ações em massa.",
  gantt: "Cronograma por fases, com datas e dependências.",
  calendar: "Prazos (ou inícios) das tarefas num calendário mensal.",
  dashboard: "Progresso x planejado, burndown, carga da equipe, horas e custo.",
}
export const WORKSPACE_VIEWS = Object.keys(VIEW_LABELS) as WorkspaceView[]

export const PRIORITY_RANK: Record<Priority, number> = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 }
export const byPriority = (a: { priority: Priority }, b: { priority: Priority }) =>
  PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]

/** Urgent first — the order the web's pickers use. */
export const priorityOptions = (["URGENT", "HIGH", "MEDIUM", "LOW"] as const).map((p) => ({
  id: p,
  name: PRIORITY_LABELS[p],
  color: PRIORITY_COLORS[p],
}))

export const taskKey = (code: string, number: number) => `${code}-${number}`
export const hours = (value: number, unit: "minutes" | "hours" = "hours") =>
  `${(unit === "minutes" ? value / 60 : value).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}h`
export const dateKey = (value: string | null | undefined) => (value ? value.slice(0, 10) : "")

export function descendantIds(tasks: { id: string; parentId: string | null }[], id: string): Set<string> {
  const children = new Map<string, string[]>()
  for (const t of tasks) if (t.parentId) children.set(t.parentId, [...(children.get(t.parentId) ?? []), t.id])
  const result = new Set<string>()
  const stack = [...(children.get(id) ?? [])]
  while (stack.length) {
    const node = stack.pop()!
    if (result.has(node)) continue
    result.add(node)
    stack.push(...(children.get(node) ?? []))
  }
  return result
}

/** Depth-first WBS order; tasks whose parent was filtered out become roots. */
export function buildTaskTree<
  T extends { id: string; parentId: string | null; priority: Priority; outlinePosition: number; number: number },
>(tasks: T[]): { task: T; depth: number }[] {
  const ids = new Set(tasks.map((t) => t.id))
  const byParent = new Map<string | null, T[]>()
  for (const task of tasks) {
    const key = task.parentId && ids.has(task.parentId) ? task.parentId : null
    byParent.set(key, [...(byParent.get(key) ?? []), task])
  }
  const order = (a: T, b: T) => byPriority(a, b) || a.outlinePosition - b.outlinePosition || a.number - b.number
  const result: { task: T; depth: number }[] = []
  const visit = (parentId: string | null, depth: number) => {
    for (const task of (byParent.get(parentId) ?? []).sort(order)) {
      result.push({ task, depth })
      visit(task.id, depth + 1)
    }
  }
  visit(null, 0)
  return result
}

/** Same count as the server: null = the task has nothing to derive from, so progress is manual. */
export function isAutoProgress(task: {
  checklistItems: unknown[]
  children: { status: TaskStatus }[]
  predecessors: { predecessor: { status: TaskStatus } }[]
  loggedMinutes: number
  estimateHours: number | null
}) {
  const hasHours = !!task.estimateHours && task.estimateHours > 0 && task.loggedMinutes > 0
  return (
    task.checklistItems.length > 0 ||
    task.children.some((c) => c.status !== "CANCELLED") ||
    task.predecessors.some((p) => p.predecessor.status !== "CANCELLED") ||
    hasHours
  )
}

// ---------- Checklist tree (flat pre-order list with depth) ----------

export const CHECKLIST_MAX_DEPTH = 2
type Row = { id: string; depth: number }

export function flattenChecklist<T extends { id: string; parentId: string | null }>(items: T[]): (T & { depth: number })[] {
  const ids = new Set(items.map((i) => i.id))
  const byParent = new Map<string | null, T[]>()
  for (const item of items) {
    const key = item.parentId && ids.has(item.parentId) ? item.parentId : null
    byParent.set(key, [...(byParent.get(key) ?? []), item])
  }
  const walk = (parentId: string | null, depth: number): (T & { depth: number })[] =>
    (byParent.get(parentId) ?? []).flatMap((item) => [
      { ...item, depth: Math.min(depth, CHECKLIST_MAX_DEPTH) },
      ...walk(item.id, depth + 1),
    ])
  return walk(null, 0)
}

export function toLayout(rows: Row[]) {
  const path: string[] = []
  return rows.map(({ id, depth }) => {
    path.length = Math.min(depth, path.length)
    const parentId = path[path.length - 1] ?? null
    path.push(id)
    return { id, parentId }
  })
}

const subtreeEnd = (rows: Row[], index: number) => {
  let end = index + 1
  while (end < rows.length && rows[end].depth > rows[index].depth) end++
  return end
}
const shift = <T extends Row>(rows: T[], delta: number) => rows.map((r) => ({ ...r, depth: r.depth + delta }))

export function indentItem<T extends Row>(rows: T[], id: string): T[] {
  const i = rows.findIndex((r) => r.id === id)
  if (i <= 0 || rows[i - 1].depth < rows[i].depth) return rows
  const end = subtreeEnd(rows, i)
  const block = rows.slice(i, end)
  if (block.some((r) => r.depth >= CHECKLIST_MAX_DEPTH)) return rows
  return [...rows.slice(0, i), ...shift(block, 1), ...rows.slice(end)]
}

export function outdentItem<T extends Row>(rows: T[], id: string): T[] {
  const i = rows.findIndex((r) => r.id === id)
  if (i < 0 || rows[i].depth === 0) return rows
  const end = subtreeEnd(rows, i)
  let parent = i - 1
  while (rows[parent].depth >= rows[i].depth) parent--
  const parentEnd = subtreeEnd(rows, parent)
  return [...rows.slice(0, i), ...rows.slice(end, parentEnd), ...shift(rows.slice(i, end), -1), ...rows.slice(parentEnd)]
}

/** Moves an item (with its sub-items) past the previous/next sibling. */
export function moveSibling<T extends Row>(rows: T[], id: string, direction: -1 | 1): T[] {
  const i = rows.findIndex((r) => r.id === id)
  if (i < 0) return rows
  const depth = rows[i].depth
  const end = subtreeEnd(rows, i)
  if (direction === 1) {
    if (end >= rows.length || rows[end].depth !== depth) return rows
    const nextEnd = subtreeEnd(rows, end)
    return [...rows.slice(0, i), ...rows.slice(end, nextEnd), ...rows.slice(i, end), ...rows.slice(nextEnd)]
  }
  let prev = i - 1
  while (prev >= 0 && rows[prev].depth > depth) prev--
  if (prev < 0 || rows[prev].depth !== depth) return rows
  return [...rows.slice(0, prev), ...rows.slice(i, end), ...rows.slice(prev, i), ...rows.slice(end)]
}
