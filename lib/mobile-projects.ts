import type { ProjectRow } from "@/services/project.service"

/** Project fields the mobile list/detail show (app/api/mobile/v1/projects). */
export function serializeProjectSummary(p: ProjectRow) {
  return {
    id: p.id,
    code: p.code,
    name: p.name,
    color: p.color,
    status: p.status,
    health: p.health,
    priority: p.priority,
    progress: p.progress,
    isOverdue: p.isOverdue,
    plannedStartDate: p.plannedStartDate,
    plannedEndDate: p.plannedEndDate,
    budgetHours: p.budgetHours,
    loggedHours: p.loggedHours,
    taskCount: p.taskCount,
    openCount: p.openCount,
    doneCount: p.doneCount,
    client: p.client,
    manager: p.manager ? { id: p.manager.id, name: p.manager.name } : null,
  }
}

export function serializeProjectDetail(p: ProjectRow) {
  return {
    ...serializeProjectSummary(p),
    description: p.description,
    objective: p.objective,
    healthReasons: p.healthReasons,
    actualStartDate: p.actualStartDate,
    actualEndDate: p.actualEndDate,
    overdueCount: p.overdueCount,
    blockedCount: p.blockedCount,
    members: p.members.map((m) => ({ userId: m.userId, name: m.name, role: m.role })),
    phases: p.phases,
  }
}
