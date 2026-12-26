import { membersOf } from "@/lib/membership"
import { prisma } from "@/lib/prisma"
import { notificationService } from "@/services/notification.service"
import { securitySettingsService } from "@/services/security-settings.service"
import { soapService } from "@/services/soap.service"

const DAY_MS = 24 * 60 * 60 * 1000
const HISTORY_DAYS = 30
const PARALLEL = 5

/** A single failed check is noise; two in a row is an outage. `recent` is newest first. */
export function monitorTransition(recent: boolean[]): "down" | "up" | null {
  const [latest, previous, older] = recent
  if (latest === false && previous === false && older !== false) return "down"
  if (latest === true && previous === false && older === false) return "up"
  return null
}

async function notifyAdmins(organizationId: string, title: string, body: string, tbcId: string) {
  const admins = await prisma.user.findMany({ where: membersOf(organizationId, "ADMIN"), select: { id: true } })
  for (const admin of admins) {
    await notificationService.create({ organizationId, userId: admin.id, type: "TBC_MONITOR", title, body, data: { tbcId } })
  }
}

/**
 * Asks each active TBC for the service description (WSDL), without user or password: a monitor that
 * authenticated with an outdated password would lock the account on the client's RM.
 */
export const tbcMonitorService = {
  async runDue(now = Date.now()) {
    const monitored = (await securitySettingsService.allPolicies()).filter(({ policy }) => policy.tbcMonitorMinutes > 0)
    if (monitored.length === 0) return { checked: 0 }
    await prisma.tbcHealthCheck.deleteMany({ where: { createdAt: { lt: new Date(now - HISTORY_DAYS * DAY_MS) } } })
    const tbcs = []
    for (const { organizationId, policy } of monitored) {
      tbcs.push(
        ...(await prisma.tbc.findMany({
          where: {
            organizationId,
            status: true,
            deletedAt: null,
            client: { deletedAt: null },
            // Half a minute of slack so a cron that fires slightly early still picks it up.
            healthChecks: { none: { createdAt: { gt: new Date(now - policy.tbcMonitorMinutes * 60_000 + 30_000) } } },
          },
          select: { id: true, name: true, link: true, organizationId: true },
          take: 200,
        }))
      )
    }

    for (let i = 0; i < tbcs.length; i += PARALLEL) {
      await Promise.all(tbcs.slice(i, i + PARALLEL).map((tbc) => this.check(tbc)))
    }
    return { checked: tbcs.length }
  },

  async check(tbc: { id: string; name: string; link: string; organizationId: string }) {
    const started = Date.now()
    let error: string | null = null
    try {
      await soapService.checkWsdl({ link: tbc.link, user: "", password: "", notRequiredLicense: false }, "wsDataServer", tbc.organizationId, { followRedirects: false })
    } catch (failure) {
      error = (failure as Error).message.slice(0, 500)
    }
    await prisma.tbcHealthCheck.create({ data: { tbcId: tbc.id, ok: !error, error, durationMs: Date.now() - started } })

    const recent = await prisma.tbcHealthCheck.findMany({ where: { tbcId: tbc.id }, orderBy: { createdAt: "desc" }, take: 3, select: { ok: true } })
    const change = monitorTransition(recent.map((r) => r.ok))
    if (change === "down") await notifyAdmins(tbc.organizationId, "TBC sem resposta", `O TBC ${tbc.name} não respondeu nas duas últimas verificações.`, tbc.id)
    if (change === "up") await notifyAdmins(tbc.organizationId, "TBC voltou a responder", `O TBC ${tbc.name} voltou a responder.`, tbc.id)
  },

  /** Each active TBC with its latest checks, newest first. */
  async status(organizationId: string, allowedClientIds: string[]) {
    return prisma.tbc.findMany({
      where: { organizationId, clientId: { in: allowedClientIds }, status: true, deletedAt: null },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        healthChecks: { orderBy: { createdAt: "desc" }, take: 20, select: { ok: true, error: true, durationMs: true, createdAt: true } },
      },
    })
  },
}
