import { PROJECT_STATUS_LABELS, TASK_STATUS_LABELS, type ProjectStatus, type TaskStatus } from "@/lib/projects"
import type { ExportTable } from "@/lib/table-export"

type Task = { number: number; title: string; status: string; dueDate: Date | string | null; completedAt?: Date | string | null }
type Project = { code: string; status: string; progress: number; plannedEndDate: Date | string | null }
type Risk = { title: string; status: string; mitigationPlan: string | null }

const DAY = 86_400_000
const date = (value: Date | string | null | undefined) => (value ? new Date(value).toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "—")

/**
 * What a client reads in the weekly meeting: where the project is, what was delivered in the last
 * 15 days, what is late, what comes next and the open risks. No hours, money or internal names.
 */
export function projectStatusReport(project: Project, tasks: Task[], risks: Risk[], now = new Date()): ExportTable {
  const due = (t: Task) => (t.dueDate ? new Date(t.dueDate).getTime() : null)
  const today = Date.parse(`${now.toISOString().slice(0, 10)}T00:00:00Z`)
  const open = tasks.filter((t) => t.status !== "DONE" && t.status !== "CANCELLED")
  const delivered = tasks.filter((t) => t.status === "DONE" && t.completedAt && new Date(t.completedAt).getTime() >= today - 15 * DAY)
  const late = open.filter((t) => due(t) !== null && due(t)! < today)
  const next = open.filter((t) => due(t) !== null && due(t)! >= today && due(t)! < today + 15 * DAY)
  const row = (section: string) => (t: Task) => [section, `${project.code}-${t.number} ${t.title}`, TASK_STATUS_LABELS[t.status as TaskStatus] ?? t.status, date(t.dueDate)]

  return {
    headers: ["Seção", "Item", "Situação", "Prazo"],
    rows: [
      ["Resumo", `${Math.round(project.progress)}% concluído · ${tasks.filter((t) => t.status === "DONE").length} de ${tasks.length} tarefas`, PROJECT_STATUS_LABELS[project.status as ProjectStatus] ?? project.status, date(project.plannedEndDate)],
      ...delivered.map(row("Entregue nos últimos 15 dias")),
      ...late.map(row("Atrasado")),
      ...next.map(row("Próximos 15 dias")),
      ...risks.filter((r) => r.status !== "CLOSED").map((r) => ["Risco em aberto", r.title, r.mitigationPlan ?? "Sem plano registrado", "—"]),
    ],
  }
}
