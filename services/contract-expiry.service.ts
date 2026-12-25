import { prisma } from "@/lib/prisma"
import { notificationService } from "@/services/notification.service"
import { securitySettingsService } from "@/services/security-settings.service"

const DAY_MS = 24 * 60 * 60 * 1000
const TYPE = "CONTRACT_EXPIRING"

/** In-app notice to the administrators about contracts close to their end date. Off until an admin sets the days. */
export const contractExpiryService = {
  async runDaily(now = Date.now()) {
    const rules = new Map(
      (await securitySettingsService.allPolicies())
        .filter(({ policy }) => policy.contractExpiryAlertDays > 0)
        .map(({ organizationId, policy }) => [organizationId, policy.contractExpiryAlertDays])
    )
    if (rules.size === 0) return { notified: 0 }
    const today = new Date(new Date(now).toISOString().slice(0, 10))
    const contracts = []
    for (const [organizationId, days] of rules) {
      contracts.push(
        ...(await prisma.clientContract.findMany({
          where: {
            status: "ACTIVE",
            deletedAt: null,
            endDate: { gte: today, lte: new Date(today.getTime() + days * DAY_MS) },
            client: { deletedAt: null, organizationId },
          },
          select: { id: true, endDate: true, client: { select: { id: true, name: true, organizationId: true } } },
        }))
      )
    }

    let notified = 0
    for (const contract of contracts) {
      const endDate = contract.endDate!.toISOString().slice(0, 10)
      // Once per contract and end date: a renewal that changes the date is announced again.
      const already = await prisma.notification.findFirst({
        where: {
          organizationId: contract.client.organizationId,
          type: TYPE,
          AND: [{ data: { path: ["contractId"], equals: contract.id } }, { data: { path: ["endDate"], equals: endDate } }],
        },
        select: { id: true },
      })
      if (already) continue
      const admins = await prisma.user.findMany({
        where: { organizationId: contract.client.organizationId, role: "ADMIN", status: true, deletedAt: null },
        select: { id: true },
      })
      for (const admin of admins) {
        await notificationService.create({
          organizationId: contract.client.organizationId,
          userId: admin.id,
          type: TYPE,
          title: "Contrato perto do fim",
          body: `O contrato de ${contract.client.name} termina em ${endDate.split("-").reverse().join("/")}.`,
          data: { contractId: contract.id, clientId: contract.client.id, endDate },
        })
        notified++
      }
    }
    return { notified }
  },
}
