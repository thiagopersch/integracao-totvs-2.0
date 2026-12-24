import { prisma } from "@/lib/prisma"
import { logger } from "@/lib/logger"
import { getClientIp } from "@/lib/client-ip"
import { deviceLabel } from "@/lib/device-label"

const KEPT = 20

export const loginHistoryService = {
  /** Never fails a login: the history is only informative. */
  async record(userId: string, channel: "web" | "mobile", headers: Headers): Promise<void> {
    try {
      await prisma.userLogin.create({
        data: { userId, channel, userAgent: headers.get("user-agent")?.slice(0, 300) ?? null, ip: getClientIp(headers) },
      })
      const old = await prisma.userLogin.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, skip: KEPT, select: { id: true } })
      if (old.length) await prisma.userLogin.deleteMany({ where: { id: { in: old.map((l) => l.id) } } })
    } catch (error) {
      logger.warn("Login history not recorded", { userId, error: (error as Error).message })
    }
  },

  async recent(userId: string) {
    const rows = await prisma.userLogin.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 10 })
    return rows.map((r) => ({ id: r.id, device: deviceLabel(r.userAgent, r.channel), ip: r.ip, at: r.createdAt.toISOString() }))
  },
}
