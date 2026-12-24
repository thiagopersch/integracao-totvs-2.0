import { prisma } from "@/lib/prisma"
import { excessHours, type ClosingDemand, type ClosingRow } from "@/lib/contract-closing"
import { round2 } from "@/lib/contract-usage"
import { periodToDateRange } from "@/lib/period"
import { contractUsageService } from "@/services/contract-usage.service"

const STATUS: Record<string, string> = { PENDING: "Pendente", IN_PROGRESS: "Em andamento", COMPLETED: "Concluída", CANCELLED: "Cancelada" }

export const contractClosingService = {
  /** One row per client with a contract in force in the month, with the demands behind the hours. */
  async build(organizationId: string, month: { year: number; month: number }, allowedClientIds: string[]): Promise<ClosingRow[]> {
    const usages = await contractUsageService.getMonthlyUsage(organizationId, month, allowedClientIds)
    if (usages.length === 0) return []
    const [contracts, demands] = await Promise.all([
      prisma.clientContract.findMany({
        where: { id: { in: usages.flatMap((u) => u.contractIds) } },
        orderBy: { startDate: "desc" },
        select: { clientId: true, monthlyValue: true, excessHourValue: true },
      }),
      prisma.demand.findMany({
        // Same demands the consumption counts.
        where: { deletedAt: null, organizationId, clientId: { in: usages.map((u) => u.clientId) }, date: periodToDateRange(month)! },
        orderBy: [{ date: "asc" }, { createdAt: "asc" }],
        select: { clientId: true, date: true, name: true, durationMinutes: true, status: true, demandAnalysts: { select: { analyst: { select: { name: true } } } } },
      }),
    ])

    return usages
      .map((usage) => {
        const own = contracts.filter((c) => c.clientId === usage.clientId)
        const list: ClosingDemand[] = demands
          .filter((d) => d.clientId === usage.clientId)
          .map((d) => ({
            date: d.date.toISOString().slice(0, 10),
            name: d.name,
            analysts: d.demandAnalysts.map((a) => a.analyst.name).join(", "),
            minutes: d.durationMinutes,
            status: STATUS[d.status] ?? d.status,
          }))
        const usedMinutes = list.reduce((sum, d) => sum + d.minutes, 0)
        return {
          clientId: usage.clientId,
          clientName: usage.clientName,
          closedScope: usage.closedScope,
          availableHours: usage.availableInMonth,
          usedHours: round2(usedMinutes / 60),
          excessHours: excessHours(usedMinutes, usage.availableInMonth),
          monthlyValue: round2(own.reduce((sum, c) => sum + (c.monthlyValue ?? 0), 0)),
          // The newest contract that has a price wins.
          excessHourValue: own.find((c) => c.excessHourValue != null)?.excessHourValue ?? null,
          demands: list,
        }
      })
      .sort((a, b) => a.clientName.localeCompare(b.clientName, "pt-BR"))
  },
}
