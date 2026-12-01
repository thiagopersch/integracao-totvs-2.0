import { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"

const MONTH_LABELS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"]
const round2 = (n: number) => Math.round(n * 100) / 100

export type YearlyUsageRow = {
  month: string
  /** Hours of demands launched in the month (for the analyst, when one is chosen). */
  horas: number
  /** Contract allowance of the month: fixed hours of the contracts in force + extra hours. */
  contrato: number
  /** horas ÷ contrato × 100 (0 without a contract that month). */
  percentual: number
}

export const dashboardClientUsageService = {
  /**
   * Month by month for one client in a year: hours of demands launched vs. contract allowance
   * (fixed hours of the contracts in force that month + extra hours registered for the month).
   * Several `clientIds` ("Todos") add up their demands and contracts. With `analystId`, only the
   * demands that analyst took part in count.
   */
  async yearlyUsage(organizationId: string, clientIds: string[], year: number, analystId?: string | null): Promise<YearlyUsageRow[]> {
    const start = new Date(Date.UTC(year, 0, 1))
    const end = new Date(Date.UTC(year + 1, 0, 1))
    const [demands, contracts, extras] = await Promise.all([
      prisma.demand.findMany({
        where: {
          organizationId,
          clientId: { in: clientIds },
          client: { deletedAt: null },
          deletedAt: null,
          date: { gte: start, lt: end },
          ...(analystId ? { demandAnalysts: { some: { analystId } } } : {}),
        },
        select: { date: true, durationMinutes: true },
      }),
      prisma.clientContract.findMany({
        where: {
          clientId: { in: clientIds },
          client: { organizationId, deletedAt: null },
          status: { notIn: ["CANCELLED", "SUSPENDED"] },
          startDate: { lt: end },
          OR: [{ endDate: null }, { endDate: { gte: start } }],
        },
        select: { contractedHours: true, startDate: true, endDate: true },
      }),
      prisma.contractExtraHours.findMany({
        where: {
          period: { startsWith: `${year}-` },
          contract: { clientId: { in: clientIds }, status: { notIn: ["CANCELLED", "SUSPENDED"] }, client: { organizationId, deletedAt: null } },
        },
        select: { period: true, hours: true },
      }),
    ])

    const minutes = new Array(12).fill(0)
    for (const d of demands) minutes[d.date.getUTCMonth()] += d.durationMinutes
    return MONTH_LABELS.map((label, m) => {
      const monthStart = new Date(Date.UTC(year, m, 1))
      const monthEnd = new Date(Date.UTC(year, m + 1, 1))
      const base = contracts
        .filter((c) => c.startDate < monthEnd && (!c.endDate || c.endDate >= monthStart))
        .reduce((sum, c) => sum + c.contractedHours, 0)
      const key = `${year}-${String(m + 1).padStart(2, "0")}`
      const extra = extras.filter((e) => e.period === key).reduce((sum, e) => sum + e.hours, 0)
      const horas = round2(minutes[m] / 60)
      const contrato = round2(base + extra)
      return { month: label, horas, contrato, percentual: contrato > 0 ? round2((horas / contrato) * 100) : 0 }
    })
  },

  /** SOAP calls per day and the latest calls of one client — logs are matched by the client's TBC links. */
  /** `range` filters the chart; the latest calls follow the period only when one is chosen (`filterRecent`), like the org-wide card. */
  async integrations(organizationId: string, clientId: string, range: { gte: Date; lt?: Date }, filterRecent = true) {
    const tbcs = await prisma.tbc.findMany({ where: { clientId, organizationId, deletedAt: null }, select: { link: true } })
    const links = [...new Set(tbcs.map((t) => t.link).filter(Boolean))]
    if (links.length === 0) return { chartData: [], recentLogs: [] }
    const [daily, recentLogs] = await Promise.all([
      prisma.$queryRaw<{ day: Date; calls: bigint }[]>(Prisma.sql`
        SELECT date_trunc('day', "created_at") AS day, COUNT(*) AS calls
        FROM "soap_logs"
        WHERE "organization_id" = ${organizationId}
          AND "dataserver" IN (${Prisma.join(links)})
          AND "created_at" >= ${range.gte}
          ${range.lt ? Prisma.sql`AND "created_at" < ${range.lt}` : Prisma.empty}
        GROUP BY day
        ORDER BY day ASC`),
      prisma.soapLog.findMany({
        where: { organizationId, dataserver: { in: links }, ...(filterRecent ? { createdAt: range } : {}) },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: { id: true, dataserver: true, process: true, method: true, status: true, duration: true, error: true, createdAt: true, user: { select: { name: true } } },
      }),
    ])
    return {
      chartData: daily.map((row) => ({
        date: new Date(row.day.toISOString().split("T")[0]).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
        calls: Number(row.calls),
      })),
      recentLogs,
    }
  },
}
