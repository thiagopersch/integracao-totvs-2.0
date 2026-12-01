import { prisma } from "@/lib/prisma"
import { logger } from "@/lib/logger"
import { getTodayDateOnly } from "@/lib/export-period"
import { sendEmail } from "@/lib/mailer"
import { buildProjectRisksDetectedNotification } from "@/lib/notification-types"
import { CLOSED_TASK_STATUSES, taskKey } from "@/lib/projects"
import { hoursExceeded } from "@/lib/project-tasks"
import { notificationService } from "@/services/notification.service"

/** A task sitting in the same (started) stage longer than this becomes a risk. */
export const STUCK_STAGE_DAYS = 7
const DAY = 86_400_000

type RuleKey = "no-dates" | "overdue" | "hours-exceeded" | "stuck"

type Desired = { autoKey: string; taskId: string; title: string; description: string; probability: number; impact: number }

type TaskFacts = {
  id: string
  number: number
  title: string
  status: string
  startDate: Date | null
  dueDate: Date | null
  estimateHours: number | null
  loggedMinutes: number
  stageChangedAt: Date | null
  stage: { name: string } | null
}

/**
 * The automatic risk rules for one open task. Each rule yields at most one risk per task, keyed
 * "<rule>:<taskId>" so re-evaluating never duplicates it.
 */
export function evaluateTaskRisks(task: TaskFacts, code: string, today: Date): Desired[] {
  const key = taskKey(code, task.number)
  const out: Desired[] = []
  const add = (rule: RuleKey, title: string, description: string, probability: number, impact: number) =>
    out.push({ autoKey: `${rule}:${task.id}`, taskId: task.id, title: `${key} — ${title}`, description, probability, impact })

  if (!task.startDate || !task.dueDate) {
    const missing = [!task.startDate && "início", !task.dueDate && "prazo"].filter(Boolean).join(" e ")
    add("no-dates", "tarefa sem datas", `"${task.title}" está sem data de ${missing} — não entra no cronograma nem nos alertas de prazo.`, 2, 2)
  }
  if (task.dueDate && task.dueDate.getTime() < today.getTime()) {
    const days = Math.round((today.getTime() - task.dueDate.getTime()) / DAY)
    add("overdue", "atrasada pelo prazo", `"${task.title}" venceu há ${days} dia(s) e ainda não foi concluída.`, 4, 3)
  }
  if (hoursExceeded(task.loggedMinutes, task.estimateHours)) {
    const pct = Math.round((task.loggedMinutes / 60 / task.estimateHours!) * 100)
    add("hours-exceeded", "horas acima da estimativa", `"${task.title}" já consumiu ${pct}% das ${task.estimateHours}h estimadas.`, 3, 3)
  }
  if (task.status !== "BACKLOG" && task.status !== "TODO" && task.stageChangedAt) {
    const days = Math.floor((today.getTime() - task.stageChangedAt.getTime()) / DAY)
    if (days > STUCK_STAGE_DAYS) {
      add("stuck", `parada em "${task.stage?.name ?? "etapa"}"`, `"${task.title}" está há ${days} dias na etapa "${task.stage?.name ?? "-"}" sem avançar.`, 3, 2)
    }
  }
  return out
}

export const projectRiskAutomationService = {
  /**
   * Re-evaluates every open task of a project: opens (or reopens) the auto risks whose condition
   * holds and closes the OPEN auto risks whose condition cleared. Risks a person moved to
   * MITIGATING/OCCURRED are left alone. Returns the ids of risks opened now.
   */
  async evaluateProject(projectId: string): Promise<string[]> {
    const project = await prisma.project.findFirst({
      where: { id: projectId, deletedAt: null },
      select: { id: true, code: true, status: true },
    })
    if (!project) return []
    const active = project.status === "PLANNING" || project.status === "IN_PROGRESS"
    const today = getTodayDateOnly()

    const tasks = active
      ? await prisma.projectTask.findMany({
          where: { projectId, deletedAt: null, status: { notIn: [...CLOSED_TASK_STATUSES] } },
          select: {
            id: true,
            number: true,
            title: true,
            status: true,
            startDate: true,
            dueDate: true,
            estimateHours: true,
            loggedMinutes: true,
            stageChangedAt: true,
            stage: { select: { name: true } },
          },
        })
      : []
    const desired = new Map(tasks.flatMap((t) => evaluateTaskRisks(t, project.code, today)).map((d) => [d.autoKey, d]))

    const existing = await prisma.projectRisk.findMany({
      where: { projectId, source: "AUTO", deletedAt: null },
      select: { id: true, autoKey: true, status: true },
    })
    const byKey = new Map(existing.map((r) => [r.autoKey, r]))
    const opened: string[] = []

    for (const d of desired.values()) {
      const risk = byKey.get(d.autoKey)
      if (!risk) {
        const created = await prisma.projectRisk.create({
          data: { projectId, source: "AUTO", status: "OPEN", ...d },
          select: { id: true },
        })
        opened.push(created.id)
      } else if (risk.status === "CLOSED") {
        await prisma.projectRisk.update({ where: { id: risk.id }, data: { status: "OPEN", notifiedAt: null, title: d.title, description: d.description } })
        opened.push(risk.id)
      } else if (risk.status === "OPEN") {
        // Keep the text current (e.g. days late).
        await prisma.projectRisk.update({ where: { id: risk.id }, data: { title: d.title, description: d.description } })
      }
    }
    const cleared = existing.filter((r) => r.status === "OPEN" && r.autoKey && !desired.has(r.autoKey)).map((r) => r.id)
    if (cleared.length) await prisma.projectRisk.updateMany({ where: { id: { in: cleared } }, data: { status: "CLOSED" } })
    return opened
  },

  /** Safe wrapper for request paths (after a task save): never throws. */
  async evaluateProjectQuietly(projectId: string) {
    try {
      return await this.evaluateProject(projectId)
    } catch (error) {
      logger.error("Falha ao avaliar riscos automáticos do projeto", { projectId, error: (error as Error).message })
      return []
    }
  },

  /**
   * Daily pass: re-evaluates the active projects, then e-mails (and notifies in-app) the project's
   * manager and members about the auto risks not notified yet — one message per person and project.
   */
  async runDaily(): Promise<{ projects: number; opened: number; notified: number }> {
    const projects = await prisma.project.findMany({
      where: { deletedAt: null, status: { in: ["PLANNING", "IN_PROGRESS"] } },
      select: { id: true },
    })
    let opened = 0
    for (const p of projects) opened += (await this.evaluateProjectQuietly(p.id)).length
    const notified = await this.notifyPending()
    return { projects: projects.length, opened, notified }
  },

  async notifyPending(): Promise<number> {
    const risks = await prisma.projectRisk.findMany({
      where: { source: "AUTO", status: "OPEN", notifiedAt: null, deletedAt: null, project: { deletedAt: null } },
      select: {
        id: true,
        title: true,
        description: true,
        project: {
          select: {
            id: true,
            code: true,
            name: true,
            organizationId: true,
            manager: { select: { id: true, name: true, email: true, status: true, deletedAt: true } },
            members: { select: { user: { select: { id: true, name: true, email: true, status: true, deletedAt: true } } } },
          },
        },
      },
    })
    const byProject = new Map<string, typeof risks>()
    for (const r of risks) byProject.set(r.project.id, [...(byProject.get(r.project.id) ?? []), r])

    let sent = 0
    for (const items of byProject.values()) {
      const project = items[0].project
      const people = new Map(
        [project.manager, ...project.members.map((m) => m.user)]
          .filter((u): u is NonNullable<typeof u> => !!u && u.status && !u.deletedAt)
          .map((u) => [u.id, u]),
      )
      const lines = items.map((r) => `• ${r.title}${r.description ? ` — ${r.description}` : ""}`)
      const subject = `[${project.code}] ${items.length} novo(s) risco(s) no projeto ${project.name}`
      const text = `Olá,\n\nA automação de riscos identificou ${items.length} novo(s) risco(s) no projeto ${project.code} — ${project.name}:\n\n${lines.join("\n")}\n\nAcesse o projeto (Visão geral › Riscos) para tratar ou mitigar.`
      const html = `<p>Olá,</p><p>A automação de riscos identificou <strong>${items.length}</strong> novo(s) risco(s) no projeto <strong>${escapeHtml(`${project.code} — ${project.name}`)}</strong>:</p><ul>${items
        .map((r) => `<li><strong>${escapeHtml(r.title)}</strong>${r.description ? ` — ${escapeHtml(r.description)}` : ""}</li>`)
        .join("")}</ul><p>Acesse o projeto (Visão geral › Riscos) para tratar ou mitigar.</p>`
      for (const user of people.values()) {
        try {
          if (user.email) await sendEmail(project.organizationId, user.email, subject, text, undefined, { html })
          await notificationService.create({
            organizationId: project.organizationId,
            userId: user.id,
            ...buildProjectRisksDetectedNotification({ projectId: project.id, projectCode: project.code, projectName: project.name, risks: items.map((r) => r.title) }),
          })
          sent++
        } catch (error) {
          logger.error("Falha ao notificar riscos automáticos", { projectId: project.id, userId: user.id, error: (error as Error).message })
        }
      }
      await prisma.projectRisk.updateMany({ where: { id: { in: items.map((r) => r.id) } }, data: { notifiedAt: new Date() } })
    }
    return sent
  },
}

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
}
