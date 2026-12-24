import { prisma } from "@/lib/prisma"
import { occupancy } from "@/lib/workload"

export const workloadService = {
  /** Hours delivered in the period and open project tasks per analyst. Cancelled demands don't count. */
  async list(organizationId: string, allowedClientIds: string[], from: Date, to: Date, analystScope?: string) {
    const analysts = await prisma.analyst.findMany({
      where: { organizationId, deletedAt: null, status: true, ...(analystScope ? { id: analystScope } : {}) },
      select: { id: true, name: true, team: true, userId: true, monthlyHourGoal: true },
      orderBy: { name: "asc" },
    })
    const [links, tasks] = await Promise.all([
      prisma.demandAnalyst.findMany({
        where: {
          analystId: { in: analysts.map((a) => a.id) },
          demand: { organizationId, deletedAt: null, clientId: { in: allowedClientIds }, status: { not: "CANCELLED" }, date: { gte: from, lt: to } },
        },
        select: { analystId: true, demand: { select: { durationMinutes: true } } },
      }),
      prisma.projectTask.findMany({
        where: {
          organizationId,
          deletedAt: null,
          assigneeId: { in: analysts.flatMap((a) => (a.userId ? [a.userId] : [])) },
          status: { notIn: ["DONE", "CANCELLED"] },
          project: { deletedAt: null, clientId: { in: allowedClientIds } },
        },
        select: { assigneeId: true, dueDate: true, estimateHours: true },
      }),
    ])
    const now = new Date()
    return analysts.map((analyst) => {
      const mine = links.filter((l) => l.analystId === analyst.id)
      const minutes = mine.reduce((sum, l) => sum + l.demand.durationMinutes, 0)
      const open = analyst.userId ? tasks.filter((t) => t.assigneeId === analyst.userId) : []
      return {
        id: analyst.id,
        name: analyst.name,
        team: analyst.team,
        goal: analyst.monthlyHourGoal,
        demands: mine.length,
        minutes,
        occupancy: occupancy(minutes, analyst.monthlyHourGoal),
        openTasks: open.length,
        lateTasks: open.filter((t) => t.dueDate && t.dueDate < now).length,
        estimatedHours: open.reduce((sum, t) => sum + (t.estimateHours ?? 0), 0),
      }
    })
  },
}
