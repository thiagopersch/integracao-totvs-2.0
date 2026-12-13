/** Shapes returned by the "projects.*" procedures (dates travel as ISO strings). */
import type { Priority, ProjectHealth, ProjectStatus } from "@/lib/labels"

import type { CustomFieldDef, CustomFieldValues } from "./fields"

export type TaskStatus = "BACKLOG" | "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "BLOCKED" | "DONE" | "CANCELLED"
export type WorkspaceView = "overview" | "kanban" | "list" | "gantt" | "calendar" | "dashboard"

export type Stage = { id: string; name: string; color: string; category: TaskStatus; wipLimit: number | null }
export type Phase = {
  id: string
  name: string
  color: string
  startDate: string | null
  endDate: string | null
  description: string | null
}
export type ProjectSettings = {
  wipEnforced?: boolean
  dueSoonDays?: number
  enabledViews: WorkspaceView[]
  defaultView: WorkspaceView
}

export type ProjectRow = {
  id: string
  code: string
  name: string
  description: string | null
  objective: string | null
  scope: string | null
  outOfScope: string | null
  assumptions: string | null
  successCriteria: string | null
  sponsorName: string | null
  status: ProjectStatus
  manualHealth: ProjectHealth | null
  health: ProjectHealth | null
  healthAuto: boolean
  healthReasons: string[]
  priority: Priority
  color: string
  plannedStartDate: string | null
  plannedEndDate: string | null
  actualStartDate: string | null
  actualEndDate: string | null
  budgetHours: number | null
  budgetAmount: number | null
  progress: number
  isOverdue: boolean
  settings: ProjectSettings
  customFields: CustomFieldValues
  client: { id: string; name: string; color: string } | null
  contract: { id: string; contractedHours: number; status: string; startDate: string } | null
  manager: { id: string; name: string } | null
  members: { userId: string; name: string }[]
  stages: Stage[]
  phases: Phase[]
  loggedHours: number
  taskCount: number
  openCount: number
  doneCount: number
  blockedCount: number
  overdueCount: number
  updatedAt: string
}

export type PickerUser = { id: string; name: string; clientIds: string[] }

export type ProjectOptions = {
  clients: { id: string; name: string; color: string }[]
  contracts: { id: string; clientId: string; contractedHours: number; status: string; startDate: string }[]
  users: PickerUser[]
  defs: CustomFieldDef[]
  can: { create: boolean; update: boolean; delete: boolean }
}

export type Tag = { id: string; name: string; color: string }

export type Workspace = {
  project: ProjectRow
  taskDefs: CustomFieldDef[]
  projectDefs: CustomFieldDef[]
  users: PickerUser[]
  taskOptions: {
    tasks: { id: string; number: number; title: string; parentId: string | null; status: TaskStatus; assigneeId: string | null }[]
    tags: Tag[]
  }
  currentUserId: string
  today: string
  can: {
    createTask: boolean
    updateTask: boolean
    deleteTask: boolean
    updateProject: boolean
    createDemand: boolean
    updateDemand: boolean
  }
}

export type TaskRow = {
  id: string
  parentId: string | null
  stageId: string | null
  phaseId: string | null
  number: number
  title: string
  status: TaskStatus
  priority: Priority
  assigneeId: string | null
  assignee: { id: string; name: string } | null
  startDate: string | null
  dueDate: string | null
  completedAt: string | null
  estimateHours: number | null
  loggedMinutes: number
  progress: number
  isMilestone: boolean
  boardPosition: number
  outlinePosition: number
  customFields: CustomFieldValues
  tags: Tag[]
  childCount: number
  commentCount: number
  checklistTotal?: number
  predecessors?: { id: string }[]
  checklistDone?: number
}

type LinkedTask = {
  id: string
  number: number
  title: string
  status: TaskStatus
  stage: { name: string; color: string } | null
}

export type ChecklistItem = { id: string; parentId: string | null; title: string; done: boolean; position: number }

export type TaskDetail = Omit<TaskRow, "checklistTotal" | "checklistDone" | "predecessors"> & {
  description: string | null
  parent: { id: string; number: number; title: string } | null
  children: (LinkedTask & { priority: Priority; assignee: { name: string } | null })[]
  predecessors: { id: string; predecessorId: string; predecessor: LinkedTask }[]
  successors: { id: string; successorId: string; successor: LinkedTask }[]
  checklistItems: ChecklistItem[]
  comments: { id: string; content: string; createdAt: string; user: { id: string; name: string } }[]
  demands: {
    id: string
    name: string
    date: string
    durationMinutes: number
    demandAnalysts: { analyst: { id: string; name: string; userId: string | null } }[]
  }[]
}

export type Risk = {
  id: string
  title: string
  description: string | null
  probability: number
  impact: number
  status: "OPEN" | "MITIGATING" | "OCCURRED" | "CLOSED"
  source?: string
  ownerId: string | null
  owner: { name: string } | null
  mitigationPlan: string | null
  dueDate: string | null
}
