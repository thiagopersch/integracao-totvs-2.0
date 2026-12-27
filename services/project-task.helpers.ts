import { prisma } from "@/lib/prisma"
import { Prisma } from "@/generated/prisma/client"
import { getTodayDateOnly } from "@/lib/export-period"
import { buildCustomFieldWhere,parseCustomFieldValues,type CustomFieldDef } from "@/lib/custom-fields"
import {
autoTaskProgress,POSITION_STEP
} from "@/lib/project-tasks"
import { CLOSED_TASK_STATUSES,parseProjectSettings } from "@/lib/projects"
import type { TaskFilters } from "@/lib/project-workspace-params"

export type Tx = Prisma.TransactionClient

export const toDateOrNull = (value?: string | null) => (value ? new Date(value) : null)

/** Child rows a task delete cleans up itself — they never block it. */
export const TASK_OWNED_MODELS = [
  "ProjectTaskDependency",
  "ProjectTaskComment",
  "ProjectTaskChecklistItem",
  "ProjectTaskTag",
  "ProjectTaskDueAlert",
]

export const taskListSelect = {
  id: true,
  projectId: true,
  parentId: true,
  stageId: true,
  phaseId: true,
  number: true,
  title: true,
  status: true,
  priority: true,
  assigneeId: true,
  startDate: true,
  dueDate: true,
  completedAt: true,
  estimateHours: true,
  loggedMinutes: true,
  progress: true,
  isMilestone: true,
  boardPosition: true,
  outlinePosition: true,
  customFields: true,
  createdAt: true,
  updatedAt: true,
  assignee: { select: { id: true, name: true, image: true } },
  tags: { select: { tag: { select: { id: true, name: true, color: true } } } },
  predecessors: { select: { id: true, predecessorId: true, lagDays: true } },
  _count: {
    select: {
      children: { where: { deletedAt: null } },
      comments: { where: { deletedAt: null } },
      checklistItems: true,
    },
  },
  checklistItems: { select: { done: true } },
} satisfies Prisma.ProjectTaskSelect

export type TaskListRow = Prisma.ProjectTaskGetPayload<{ select: typeof taskListSelect }>

export function toTaskDTO(task: TaskListRow) {
  const { tags, checklistItems, _count, customFields, ...rest } = task
  return {
    ...rest,
    customFields: parseCustomFieldValues(customFields),
    tags: tags.map((t) => t.tag),
    childCount: _count.children,
    commentCount: _count.comments,
    checklistTotal: _count.checklistItems,
    checklistDone: checklistItems.filter((i) => i.done).length,
  }
}

export type ProjectTaskDTO = ReturnType<typeof toTaskDTO>

export function addDays(date: Date, days: number) {
  return new Date(date.getTime() + days * 86_400_000)
}

/** Prisma where for the workspace task filters (shared by every view). */
export function buildTaskWhere(
  projectId: string,
  filters: TaskFilters,
  userId: string,
  defs: CustomFieldDef[]
): Prisma.ProjectTaskWhereInput {
  const and: Prisma.ProjectTaskWhereInput[] = [{ projectId, deletedAt: null }]
  const today = getTodayDateOnly()

  if (filters.q) {
    const n = Number(filters.q.replace(/^.*-/, ""))
    and.push({
      OR: [
        { title: { contains: filters.q, mode: "insensitive" } },
        { description: { contains: filters.q, mode: "insensitive" } },
        ...(Number.isInteger(n) && n > 0 ? [{ number: n }] : []),
      ],
    })
  }
  if (filters.assignee === "me") and.push({ assigneeId: userId })
  else if (filters.assignee === "none") and.push({ assigneeId: null })
  else if (filters.assignee) and.push({ assigneeId: filters.assignee })

  if (filters.stage.length) and.push({ stageId: { in: filters.stage } })
  else if (!filters.showCancelled) and.push({ status: { not: "CANCELLED" } })
  if (filters.phase === "none") and.push({ phaseId: null })
  else if (filters.phase) and.push({ phaseId: filters.phase })

  if (filters.priority.length) and.push({ priority: { in: filters.priority } })
  if (filters.tag) and.push({ tags: { some: { tagId: filters.tag } } })

  if (filters.due === "overdue") and.push({ dueDate: { lt: today }, status: { notIn: [...CLOSED_TASK_STATUSES] } })
  else if (filters.due === "week") and.push({ dueDate: { gte: today, lt: addDays(today, 7) } })
  else if (filters.due === "none") and.push({ dueDate: null })

  and.push(...(buildCustomFieldWhere(defs, filters.customFields) as Prisma.ProjectTaskWhereInput[]))
  return { AND: and }
}

export async function nextNumber(tx: Tx, projectId: string) {
  const last = await tx.projectTask.aggregate({ where: { projectId }, _max: { number: true } })
  return (last._max.number ?? 0) + 1
}

export async function endOfColumn(tx: Tx, projectId: string, stageId: string, excludeId?: string) {
  const last = await tx.projectTask.aggregate({
    where: { projectId, stageId, deletedAt: null, ...(excludeId ? { id: { not: excludeId } } : {}) },
    _max: { boardPosition: true },
  })
  return (last._max.boardPosition ?? 0) + POSITION_STEP
}

/**
 * Recomputes `progress` of tasks with checklist, subtasks, predecessors or logged hours against an
 * estimate (`autoTaskProgress`). DONE tasks stay at 100 and tasks with none keep their manual value.
 */
export async function syncTaskProgress(tx: Tx, taskIds: (string | null | undefined)[]) {
  for (const id of new Set(taskIds.filter((x): x is string => !!x))) {
    const task = await tx.projectTask.findFirst({
      where: { id, deletedAt: null },
      select: {
        status: true,
        progress: true,
        loggedMinutes: true,
        estimateHours: true,
        checklistItems: { select: { done: true } },
        children: { where: { deletedAt: null }, select: { status: true } },
        predecessors: {
          where: { predecessor: { deletedAt: null } },
          select: { predecessor: { select: { status: true } } },
        },
      },
    })
    if (!task || task.status === "DONE") continue
    const progress = autoTaskProgress(task.checklistItems, task.children, {
      predecessors: task.predecessors.map((d) => d.predecessor),
      loggedMinutes: task.loggedMinutes,
      estimateHours: task.estimateHours,
    })
    if (progress !== null && progress !== task.progress)
      await tx.projectTask.update({ where: { id }, data: { progress } })
  }
}

export async function endOfSiblings(tx: Tx, projectId: string, parentId: string | null) {
  const last = await tx.projectTask.aggregate({
    where: { projectId, parentId, deletedAt: null },
    _max: { outlinePosition: true },
  })
  return (last._max.outlinePosition ?? 0) + POSITION_STEP
}

/**
 * Resolves the workflow stage of a task: the given one (must belong to the project) or, by default,
 * the first "a fazer" stage (else the first stage). The task status mirrors the stage category.
 */
export async function resolveStage(projectId: string, stageId?: string | null) {
  if (stageId) {
    const stage = await prisma.projectStage.findFirst({ where: { id: stageId, projectId, deletedAt: null } })
    if (!stage) throw new Error("Etapa não encontrada neste projeto")
    return stage
  }
  const stages = await prisma.projectStage.findMany({
    where: { projectId, deletedAt: null },
    orderBy: { position: "asc" },
  })
  const stage = stages.find((s) => s.category === "TODO") ?? stages.find((s) => s.category === "BACKLOG") ?? stages[0]
  if (!stage) throw new Error("Defina as etapas do projeto antes de criar tarefas")
  return stage
}

export async function resolvePhase(projectId: string, phaseId?: string | null) {
  if (!phaseId) return null
  const phase = await prisma.projectPhase.findFirst({
    where: { id: phaseId, projectId, deletedAt: null },
    select: { id: true },
  })
  if (!phase) throw new Error("Fase não encontrada neste projeto")
  return phase.id
}

/** WIP limit of a column a task is entering (only when the project opted in via `settings.wipEnforced`). */
export async function assertWipRoom(
  projectId: string,
  stage: { id: string; name: string; wipLimit: number | null },
  projectSettings: unknown
) {
  if (!stage.wipLimit || !parseProjectSettings(projectSettings).wipEnforced) return
  const inColumn = await prisma.projectTask.count({ where: { projectId, stageId: stage.id, deletedAt: null } })
  if (inColumn >= stage.wipLimit) {
    throw new Error(`Limite WIP de "${stage.name}" atingido (${stage.wipLimit}). Conclua ou mova outra tarefa antes.`)
  }
}

export function isUniqueViolation(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"
}
