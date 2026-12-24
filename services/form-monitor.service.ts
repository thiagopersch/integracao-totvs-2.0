import { prisma } from "@/lib/prisma"
import { safeHttpGet } from "@/lib/url-safety.server"
import { notificationService } from "@/services/notification.service"

type Monitor = { id: string; organizationId: string; name: string; url: string; expectedText: string | null; failures: number }

/** Why the page counts as broken, or null when it answered as expected. */
export function pageProblem(status: number, body: string, expectedText: string | null): string | null {
  if (status >= 400) return `A página respondeu com erro ${status}`
  if (expectedText && !body.includes(expectedText)) return "O texto esperado não apareceu na página"
  return null
}

/** One failure is noise: the alert goes out on the second in a row, the recovery after that. */
export function failureAlert(previous: number, ok: boolean): "down" | "up" | null {
  if (!ok && previous === 1) return "down"
  if (ok && previous >= 2) return "up"
  return null
}

export const formMonitorService = {
  async runDue(now = Date.now()) {
    const enabled = await prisma.formMonitor.findMany({ where: { enabled: true }, take: 500 })
    // Half a minute of slack so a cron that fires slightly early still picks it up.
    const due = enabled.filter((m) => !m.lastCheckedAt || now - m.lastCheckedAt.getTime() >= m.intervalMinutes * 60_000 - 30_000).slice(0, 50)
    for (let i = 0; i < due.length; i += 5) await Promise.all(due.slice(i, i + 5).map((m) => this.check(m)))
    return { checked: due.length }
  },

  async check(monitor: Monitor) {
    let error: string | null
    try {
      const response = await safeHttpGet(monitor.url, { timeout: 20_000 })
      error = pageProblem(response.status, String(response.data), monitor.expectedText)
    } catch (failure) {
      error = (failure as Error).message.slice(0, 300)
    }
    await prisma.formMonitor.update({
      where: { id: monitor.id },
      data: { failures: error ? monitor.failures + 1 : 0, lastError: error, lastCheckedAt: new Date() },
    })
    const alert = failureAlert(monitor.failures, !error)
    if (alert) await this.notifyAdmins(monitor, alert, error)
    return error
  },

  async notifyAdmins(monitor: Monitor, alert: "down" | "up", error: string | null) {
    const admins = await prisma.user.findMany({ where: { organizationId: monitor.organizationId, role: "ADMIN", status: true, deletedAt: null }, select: { id: true } })
    for (const admin of admins) {
      await notificationService.create({
        organizationId: monitor.organizationId,
        userId: admin.id,
        type: "FORM_MONITOR",
        title: alert === "down" ? "Ficha com problema" : "Ficha voltou ao normal",
        body: alert === "down" ? `${monitor.name} falhou nas duas últimas verificações: ${error}` : `${monitor.name} voltou a responder.`,
        data: { monitorId: monitor.id },
      })
    }
  },
}
