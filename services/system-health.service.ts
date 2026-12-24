import { CRON_TASKS, type CronTask } from "@/lib/jobs/cron"
import { isMissingTableError } from "@/lib/prisma-errors"
import { prisma } from "@/lib/prisma"
import { redis } from "@/lib/redis"
import { passwordResetService } from "@/services/password-reset.service"

export type HealthCheck = { label: string; ok: boolean; detail: string }

const TASK_LABELS: Record<CronTask, string> = {
  backup: "Backups agendados",
  "project-deadline": "Avisos de prazo de projetos",
  "project-risks": "Riscos de projetos",
  "demand-report": "Envio de relatórios",
  "rubeus-routine": "Rotina de erros Rubeus",
  "rubeus-purge": "Limpeza Rubeus",
  housekeeping: "Contas sem uso e histórico",
  "contract-expiry": "Vencimento de contratos",
  "tbc-monitor": "Monitor de TBC",
  "sheet-sync": "Sincronização de planilhas",
}

async function redisCheck(): Promise<HealthCheck> {
  const label = "Redis (limite de tentativas e cache)"
  if (!redis) return { label, ok: false, detail: "Não configurado: os limites valem por instância." }
  try {
    await redis.ping()
    return { label, ok: true, detail: "Respondendo." }
  } catch {
    return { label, ok: false, detail: "Configurado, mas não respondeu." }
  }
}

/** What the deployment has in place and when each periodic task last ran. Never returns a secret. */
export const systemHealthService = {
  async checks(organizationId: string): Promise<HealthCheck[]> {
    const [emailProblems, redisState] = await Promise.all([passwordResetService.deliveryProblems(organizationId), redisCheck()])
    const production = process.env.NODE_ENV === "production"
    const has = (name: string) => !!process.env[name]
    return [
      { label: "Envio de e-mail", ok: emailProblems.length === 0, detail: emailProblems.join(" ") || "Configurado." },
      redisState,
      {
        label: "Armazenamento de arquivos",
        ok: !production || has("BLOB_READ_WRITE_TOKEN") || has("BLOB_STORE_ID"),
        detail: production ? "Vercel Blob." : "Desenvolvimento: arquivos locais.",
      },
      { label: "Tarefas agendadas", ok: has("CRON_SECRET") || has("QSTASH_TOKEN"), detail: has("CRON_SECRET") || has("QSTASH_TOKEN") ? "Gatilho protegido." : "Sem CRON_SECRET: as tarefas não são disparadas." },
      { label: "Endereço público", ok: has("NEXT_PUBLIC_APP_URL"), detail: process.env.NEXT_PUBLIC_APP_URL ?? "Sem NEXT_PUBLIC_APP_URL: links em e-mails ficam errados." },
    ]
  },

  /** `runs` is null while the table's migration has not been applied. */
  async cronRuns() {
    let rows: Awaited<ReturnType<typeof prisma.cronRun.findMany>>
    try {
      rows = await prisma.cronRun.findMany()
    } catch (error) {
      if (isMissingTableError(error)) return null
      throw error
    }
    const byTask = new Map(rows.map((row) => [row.task, row]))
    return (Object.keys(CRON_TASKS) as CronTask[]).map((task) => ({ task, label: TASK_LABELS[task], run: byTask.get(task) ?? null }))
  },
}
