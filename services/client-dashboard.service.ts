import { prisma } from "@/lib/prisma"
import { appDayKey, dayLabel, fillDays, lastAppDays, type InstantRange } from "@/lib/app-time"
import { currentMonth, periodKey, isClosedScope, round2, usagePercent } from "@/lib/contract-usage"
import { shortMonthLabel, type Month } from "@/lib/finance"
import { periodToDateRange } from "@/lib/period"
import {
  CLOSED_TASK_STATUSES,
  PRIORITY_COLORS,
  PRIORITY_LABELS,
  PROJECT_HEALTH_COLORS,
  PROJECT_HEALTH_LABELS,
  PROJECT_STATUS_COLORS,
  PROJECT_STATUS_LABELS,
  RISK_STATUS_COLORS,
  RISK_STATUS_LABELS,
  TASK_STATUS_COLORS,
  TASK_STATUS_LABELS,
} from "@/lib/projects"
import { contractUsageService } from "@/services/contract-usage.service"
import { dashboardClientUsageService } from "@/services/dashboard-client-usage.service"
import { dashboardIntegrationsService } from "@/services/dashboard-integrations.service"

/** `logTypeId` of a failed Rubeus log (see lib/rubeus-logs/types.ts). */
export const RUBEUS_ERROR_TYPE = 1

export type NamedValue = { name: string; value: number; color?: string }

const DEMAND_STATUS_LABELS: Record<string, string> = {
  PENDING: "Pendente",
  IN_PROGRESS: "Em andamento",
  COMPLETED: "Concluída",
  CANCELLED: "Cancelada",
}
const DEMAND_STATUS_COLORS: Record<string, string> = {
  PENDING: "#f59e0b",
  IN_PROGRESS: "#3b82f6",
  COMPLETED: "#22c55e",
  CANCELLED: "#6b7280",
}
const OUTCOME_LABELS: Record<string, string> = {
  OK: "Acesso liberado",
  PIN_REQUIRED: "Pediu código",
  PIN_INVALID: "Código errado",
  PIN_LOCKED: "Bloqueado",
}
const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]

const round1 = (n: number) => Math.round(n * 10) / 10

/** The trailing months, oldest first. */
export function trailingMonths(count = 12): Month[] {
  const now = currentMonth()
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(now.year, now.month - 1 - (count - 1 - i), 1))
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 }
  })
}

/** Date-only range (`demands.date`) covering the months. */
function monthsRange(months: Month[]) {
  return { gte: periodToDateRange(months[0])!.gte, lt: periodToDateRange(months[months.length - 1])!.lt }
}

const monthKeyOf = (date: Date) => periodKey({ year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 })

function tally(values: [string, number][], limit = 10): NamedValue[] {
  const totals = new Map<string, number>()
  for (const [name, value] of values) totals.set(name, (totals.get(name) ?? 0) + value)
  return [...totals]
    .map(([name, value]) => ({ name, value: round1(value) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, limit)
}

function byStatus<T extends string>(
  values: T[],
  labels: Record<string, string>,
  colors: Record<string, string>
): NamedValue[] {
  return Object.keys(labels)
    .map((key) => ({ name: labels[key], color: colors[key], value: values.filter((v) => v === key).length }))
    .filter((row) => row.value > 0)
}

/** Errors per day of a client's Rubeus logs, in the app's time zone. */
async function errorsPerDay(organizationId: string, clientId: string, range: InstantRange) {
  const rows = await prisma.rubeusLog.findMany({
    where: { organizationId, clientId, logTypeId: RUBEUS_ERROR_TYPE, createdAtRubeus: range },
    select: { createdAtRubeus: true },
  })
  const totals = new Map<string, number>()
  for (const row of rows) {
    if (!row.createdAtRubeus) continue
    const key = appDayKey(row.createdAtRubeus)
    totals.set(key, (totals.get(key) ?? 0) + 1)
  }
  return fillDays(
    [...totals].map(([key, errors]) => ({ key, errors })),
    range,
    { errors: 0 }
  ) as { day: string; errors: number }[]
}

export type OverviewAccess = {
  demands: boolean
  contracts: boolean
  projects: boolean
  soap: boolean
  backups: boolean
  logs: boolean
}

export const clientDashboardService = {
  async getOverview(organizationId: string, clientId: string, access: OverviewAccess, analystScope: string | null, branchId: string | null = null) {
    const months = trailingMonths()
    const week = lastAppDays(7)
    const month = lastAppDays(30)
    const demandWhere = {
      organizationId,
      clientId,
      deletedAt: null,
      ...(branchId ? { branchId } : {}),
      ...(analystScope ? { demandAnalysts: { some: { analystId: analystScope } } } : {}),
    }

    const [demands, usage, projects, soap, backups, logs, branchHours] = await Promise.all([
      access.demands
        ? Promise.all([
            prisma.demand.count({ where: { ...demandWhere, status: { in: ["PENDING", "IN_PROGRESS"] } } }),
            prisma.demand.findMany({
              where: { ...demandWhere, date: monthsRange(months) },
              select: { date: true, durationMinutes: true },
            }),
          ])
        : null,
      access.contracts ? contractUsageService.getMonthlyUsage(organizationId, currentMonth(), [clientId]) : null,
      access.projects
        ? prisma.project.count({
            where: {
              organizationId,
              clientId,
              deletedAt: null,
              status: { in: ["PLANNING", "IN_PROGRESS", "ON_HOLD"] },
            },
          })
        : null,
      access.soap ? dashboardIntegrationsService.getSoapSummary(organizationId, [clientId], month) : null,
      access.backups
        ? Promise.all([
            prisma.filter.count({ where: { organizationId, clientId, deletedAt: null, status: true } }),
            prisma.filter.count({
              where: { organizationId, clientId, deletedAt: null, status: true, lastBackupStatus: "ERROR" },
            }),
          ])
        : null,
      access.logs
        ? Promise.all([
            prisma.rubeusLog.count({
              where: { organizationId, clientId, logTypeId: RUBEUS_ERROR_TYPE, createdAtRubeus: week },
            }),
            errorsPerDay(organizationId, clientId, month),
          ])
        : null,
      // The contract is the client's; with a filial picked the card shows what that filial used of it.
      // Not analyst-scoped, like the contract usage itself.
      access.contracts && branchId
        ? prisma.demand.aggregate({
            where: { organizationId, clientId, branchId, deletedAt: null, date: periodToDateRange(currentMonth())! },
            _sum: { durationMinutes: true },
          })
        : null,
    ])
    const usedByBranch = branchHours ? round2((branchHours._sum.durationMinutes ?? 0) / 60) : null

    return {
      openDemands: demands?.[0] ?? null,
      demandsMonthly: demands
        ? months.map((m) => {
            const rows = demands[1].filter((d) => monthKeyOf(d.date) === periodKey(m))
            return {
              month: shortMonthLabel(periodKey(m)),
              demandas: rows.length,
              horas: round1(rows.reduce((s, d) => s + d.durationMinutes, 0) / 60),
            }
          })
        : null,
      contract: usage?.[0]
        ? {
            used: usedByBranch ?? usage[0].usedHours,
            contracted: usage[0].contractedHours,
            percent: usedByBranch === null ? usage[0].percent : usagePercent(usedByBranch, usage[0].contractedHours),
          }
        : null,
      activeProjects: projects,
      soap: soap ? { calls: soap.calls, successRate: soap.successRate } : null,
      backups: backups ? { filters: backups[0], failing: backups[1] } : null,
      errorsLastWeek: logs?.[0] ?? null,
      errorsDaily: logs?.[1] ?? null,
    }
  },

  /** `months` is the charted window; `analystScope` restricts to one analyst's demands. */
  async getDemands(
    organizationId: string,
    clientId: string,
    months: Month[],
    analystScope: string | null,
    withAnalysts: boolean,
    branchId: string | null = null
  ) {
    const demands = await prisma.demand.findMany({
      where: {
        organizationId,
        clientId,
        deletedAt: null,
        date: monthsRange(months),
        ...(branchId ? { branchId } : {}),
        ...(analystScope ? { demandAnalysts: { some: { analystId: analystScope } } } : {}),
      },
      select: {
        date: true,
        durationMinutes: true,
        status: true,
        priority: true,
        projectId: true,
        demandAnalysts: { select: { analyst: { select: { name: true } } } },
        demandDemandTypes: { select: { demandType: { select: { name: true } } } },
        demandDepartments: { select: { department: { select: { name: true } } } },
        demandRequesters: { select: { requester: { select: { name: true } } } },
        demandTags: { select: { tag: { select: { name: true } } } },
      },
    })

    const hours = (minutes: number) => minutes / 60
    const total = demands.reduce((s, d) => s + d.durationMinutes, 0)
    const weekdays: NamedValue[] = WEEKDAYS.map((name) => ({ name, value: 0 }))
    for (const d of demands) weekdays[d.date.getUTCDay()].value += 1

    return {
      kpis: {
        count: demands.length,
        hours: round1(hours(total)),
        open: demands.filter((d) => d.status === "PENDING" || d.status === "IN_PROGRESS").length,
        avgHours: demands.length ? round1(hours(total) / demands.length) : 0,
      },
      monthly: months.map((m) => {
        const rows = demands.filter((d) => monthKeyOf(d.date) === periodKey(m))
        const project = rows.filter((d) => d.projectId).reduce((s, d) => s + d.durationMinutes, 0)
        const all = rows.reduce((s, d) => s + d.durationMinutes, 0)
        return {
          month: shortMonthLabel(periodKey(m)),
          demandas: rows.length,
          avulsas: round1(hours(all - project)),
          projetos: round1(hours(project)),
        }
      }),
      status: byStatus(
        demands.map((d) => d.status),
        DEMAND_STATUS_LABELS,
        DEMAND_STATUS_COLORS
      ),
      priority: byStatus(
        demands.map((d) => d.priority),
        PRIORITY_LABELS,
        PRIORITY_COLORS
      ),
      types: tally(
        demands.flatMap((d) =>
          d.demandDemandTypes.map((l): [string, number] => [l.demandType.name, hours(d.durationMinutes)])
        )
      ),
      departments: tally(
        demands.flatMap((d) =>
          d.demandDepartments.map((l): [string, number] => [l.department.name, hours(d.durationMinutes)])
        )
      ),
      requesters: tally(demands.flatMap((d) => d.demandRequesters.map((l): [string, number] => [l.requester.name, 1]))),
      tags: tally(
        demands.flatMap((d) => d.demandTags.map((l): [string, number] => [l.tag.name, hours(d.durationMinutes)]))
      ),
      analysts: withAnalysts
        ? tally(
            demands.flatMap((d) =>
              d.demandAnalysts.map((l): [string, number] => [l.analyst.name, hours(d.durationMinutes)])
            )
          )
        : null,
      weekdays,
    }
  },

  async getContracts(organizationId: string, clientId: string, year: number) {
    const [usage, contracts, alerts] = await Promise.all([
      dashboardClientUsageService.yearlyUsage(organizationId, [clientId], year),
      prisma.clientContract.findMany({
        where: { clientId, client: { organizationId } },
        select: {
          status: true,
          type: true,
          contractedHours: true,
          monthlyValue: true,
          startDate: true,
          endDate: true,
          extraHours: { where: { period: { startsWith: `${year}-` } }, select: { period: true, hours: true } },
        },
        orderBy: { startDate: "desc" },
      }),
      prisma.contractUsageAlert.findMany({
        // Closed-scope alerts aren't monthly ("scope:<id>"): they are placed by when they happened.
        where: {
          organizationId,
          clientId,
          OR: [
            { period: { startsWith: `${year}-` } },
            { period: { startsWith: "scope:" }, createdAt: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) } },
          ],
        },
        select: { period: true, threshold: true, createdAt: true },
      }),
    ])

    const months = Array.from({ length: 12 }, (_, i) => periodKey({ year, month: i + 1 }))
    const active = contracts.filter((c) => c.status === "ACTIVE")

    return {
      kpis: {
        activeContracts: active.length,
        monthlyHours: round1(active.reduce((s, c) => s + (isClosedScope(c) ? 0 : c.contractedHours), 0)),
        monthlyValue: active.reduce((s, c) => s + (c.monthlyValue ?? 0), 0),
        usedInYear: round1(usage.reduce((s, r) => s + r.horas, 0)),
      },
      // The per-client breakdown (with analyst names) of the shared service is not sent to the browser.
      usage: usage.map((r) => ({ month: r.month, horas: r.horas, contrato: r.contrato, percentual: r.percentual })),
      extraHours: months.map((key) => ({
        month: shortMonthLabel(key),
        horas: round1(
          contracts
            .flatMap((c) => c.extraHours)
            .filter((e) => e.period === key)
            .reduce((s, e) => s + e.hours, 0)
        ),
      })),
      alerts: months.map((key) => ({
        month: shortMonthLabel(key),
        maior: Math.max(0, ...alerts.filter((a) => (a.period.startsWith("scope:") ? a.createdAt.toISOString().slice(0, 7) : a.period) === key).map((a) => a.threshold)),
      })),
    }
  },

  async getProjects(organizationId: string, clientId: string) {
    const months = trailingMonths()
    const projects = await prisma.project.findMany({
      where: { organizationId, clientId, deletedAt: null },
      select: {
        name: true,
        status: true,
        health: true,
        priority: true,
        progress: true,
        budgetHours: true,
        tasks: {
          where: { deletedAt: null },
          select: { status: true, dueDate: true, completedAt: true, estimateHours: true, loggedMinutes: true },
        },
        timeEntries: { where: { deletedAt: null, date: monthsRange(months) }, select: { date: true, minutes: true } },
        risks: { where: { deletedAt: null }, select: { status: true, probability: true, impact: true } },
      },
      orderBy: { name: "asc" },
    })

    const tasks = projects.flatMap((p) => p.tasks)
    const entries = projects.flatMap((p) => p.timeEntries)
    const risks = projects.flatMap((p) => p.risks)
    const today = new Date(`${appDayKey(new Date())}T00:00:00.000Z`)
    const overdue = tasks.filter(
      (t) => t.dueDate && t.dueDate < today && !(CLOSED_TASK_STATUSES as readonly string[]).includes(t.status)
    )
    // Rows are impact (5 at the top), columns probability.
    const matrix = Array.from({ length: 5 }, () => Array<number>(5).fill(0))
    for (const r of risks.filter((r) => r.status !== "CLOSED")) {
      const impact = Math.min(5, Math.max(1, r.impact))
      const probability = Math.min(5, Math.max(1, r.probability))
      matrix[5 - impact][probability - 1] += 1
    }

    return {
      kpis: {
        projects: projects.length,
        avgProgress: projects.length ? Math.round(projects.reduce((s, p) => s + p.progress, 0) / projects.length) : 0,
        overdueTasks: overdue.length,
        openRisks: risks.filter((r) => r.status !== "CLOSED").length,
      },
      status: byStatus(
        projects.map((p) => p.status),
        PROJECT_STATUS_LABELS,
        PROJECT_STATUS_COLORS
      ),
      health: byStatus(
        projects.flatMap((p) => (p.health ? [p.health] : [])),
        PROJECT_HEALTH_LABELS,
        PROJECT_HEALTH_COLORS
      ),
      priority: byStatus(
        projects.map((p) => p.priority),
        PRIORITY_LABELS,
        PRIORITY_COLORS
      ),
      progress: projects.slice(0, 15).map((p) => ({ name: p.name, value: Math.round(p.progress) })),
      budget: projects.slice(0, 15).map((p) => ({
        name: p.name,
        orcado: round1(p.budgetHours ?? 0),
        estimado: round1(p.tasks.reduce((s, t) => s + (t.estimateHours ?? 0), 0)),
        realizado: round1(p.tasks.reduce((s, t) => s + t.loggedMinutes, 0) / 60),
      })),
      taskStatus: byStatus(
        tasks.map((t) => t.status),
        TASK_STATUS_LABELS,
        TASK_STATUS_COLORS
      ),
      completedMonthly: months.map((m) => ({
        month: shortMonthLabel(periodKey(m)),
        concluidas: tasks.filter((t) => t.completedAt && monthKeyOf(t.completedAt) === periodKey(m)).length,
      })),
      hoursMonthly: months.map((m) => ({
        month: shortMonthLabel(periodKey(m)),
        horas: round1(
          entries.filter((e) => monthKeyOf(e.date) === periodKey(m)).reduce((s, e) => s + e.minutes, 0) / 60
        ),
      })),
      riskStatus: byStatus(
        risks.map((r) => r.status),
        RISK_STATUS_LABELS,
        RISK_STATUS_COLORS
      ),
      riskMatrix: matrix,
    }
  },

  /** Accesses to the client's public share links. */
  async getShareAccesses(organizationId: string, clientId: string, range: InstantRange) {
    const accesses = await prisma.clientShareLinkAccess.findMany({
      where: { organizationId, link: { clientId }, createdAt: range },
      select: { createdAt: true, outcome: true },
    })
    const days = new Map<string, number>()
    for (const a of accesses) days.set(appDayKey(a.createdAt), (days.get(appDayKey(a.createdAt)) ?? 0) + 1)
    return {
      daily: [...days]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, acessos]) => ({ day: dayLabel(key), acessos })),
      outcomes: tally(accesses.map((a): [string, number] => [OUTCOME_LABELS[a.outcome] ?? a.outcome, 1])),
    }
  },
}

export type ClientOverview = Awaited<ReturnType<typeof clientDashboardService.getOverview>>
export type ClientDemands = Awaited<ReturnType<typeof clientDashboardService.getDemands>>
export type ClientContracts = Awaited<ReturnType<typeof clientDashboardService.getContracts>>
export type ClientProjects = Awaited<ReturnType<typeof clientDashboardService.getProjects>>
