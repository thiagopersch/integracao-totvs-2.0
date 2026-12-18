import { addBranchUsage, type BranchUsage, type ClientBranchUsage } from "@/lib/client-branch-split"
import type { InstantRange } from "@/lib/app-time"
import { dashboardIntegrationsService } from "@/services/dashboard-integrations.service"
import { prisma } from "@/lib/prisma"
import { isClosedScope, scopeBalanceBefore } from "@/lib/contract-usage"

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
  /** The month's clients (with demands or a contract in force), most hours first — chart tooltip. */
  breakdown: ClientMonthUsage[]
}

export type ClientMonthUsage = {
  clientId: string
  /** Demand figures of the month per branch. */
  branches: BranchUsage[]
  client: string
  color: string
  horas: number
  contrato: number
  percentual: number
  /** Analysts of the client's demands in the month; a demand with several counts under each. */
  analysts: { name: string; horas: number }[]
}

export const dashboardClientUsageService = {
  /**
   * Month by month for one client in a year: hours of demands launched vs. contract allowance
   * (fixed hours of the contracts in force that month + extra hours registered for the month).
   * Several `clientIds` ("Todos") add up their demands and contracts. With `analystId`, only the
   * demands that analyst took part in count. With `branchId`, only that branch's demands count —
   * the allowance (and a closed scope's balance) stays the client's.
   */
  async yearlyUsage(
    organizationId: string,
    clientIds: string[],
    year: number,
    analystId?: string | null,
    branchId?: string | null,
    /** Main dashboard: only ACTIVE contracts count (a client's own view keeps every contract in force). */
    { activeContractsOnly = false }: { activeContractsOnly?: boolean } = {}
  ): Promise<YearlyUsageRow[]> {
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
          ...(branchId ? { branchId } : {}),
        },
        select: {
          date: true,
          durationMinutes: true,
          branchId: true,
          client: { select: { id: true, name: true, color: true } },
          demandAnalysts: { select: { analyst: { select: { id: true, name: true } } } },
        },
      }),
      prisma.clientContract.findMany({
        where: {
          clientId: { in: clientIds },
          client: { organizationId, deletedAt: null },
          status: activeContractsOnly ? "ACTIVE" : { notIn: ["CANCELLED", "SUSPENDED"] },
          startDate: { lt: end },
          OR: [{ endDate: null }, { endDate: { gte: start } }],
        },
        select: {
          contractedHours: true,
          type: true,
          startDate: true,
          endDate: true,
          extraHours: { select: { period: true, hours: true } },
          client: { select: { id: true, name: true, color: true } },
        },
      }),
      prisma.contractExtraHours.findMany({
        where: {
          period: { startsWith: `${year}-` },
          contract: { clientId: { in: clientIds }, status: { notIn: ["CANCELLED", "SUSPENDED"] }, client: { organizationId, deletedAt: null } },
        },
        select: { period: true, hours: true, contract: { select: { clientId: true } } },
      }),
    ])

    // Closed scopes: the client's whole history since they started (not only this analyst's or this year's).
    const closed = contracts.filter(isClosedScope)
    const scopeDemands = closed.length
      ? await prisma.demand.findMany({
          where: {
            organizationId,
            clientId: { in: closed.map((c) => c.client.id) },
            deletedAt: null,
            date: { gte: new Date(Math.min(...closed.map((c) => c.startDate.getTime()))), lt: end },
          },
          select: { clientId: true, date: true, durationMinutes: true },
        })
      : []

    const percentOf = (horas: number, contrato: number) => (contrato > 0 ? round2((horas / contrato) * 100) : 0)
    return MONTH_LABELS.map((label, m) => {
      const monthStart = new Date(Date.UTC(year, m, 1))
      const monthEnd = new Date(Date.UTC(year, m + 1, 1))
      const key = `${year}-${String(m + 1).padStart(2, "0")}`

      type Totals = { client: string; color: string; minutes: number; contrato: number; analysts: Map<string, { name: string; minutes: number }> }
      const byClient = new Map<string, Totals>()
      const totalsOf = (client: { id: string; name: string; color: string }) => {
        const found = byClient.get(client.id)
        if (found) return found
        const created: Totals = { client: client.name, color: client.color, minutes: 0, contrato: 0, analysts: new Map() }
        byClient.set(client.id, created)
        return created
      }

      const branches: ClientBranchUsage = {}
      let minutes = 0
      for (const demand of demands) {
        if (demand.date.getUTCMonth() !== m) continue
        minutes += demand.durationMinutes
        const totals = totalsOf(demand.client)
        totals.minutes += demand.durationMinutes
        addBranchUsage(branches, demand.client.id, demand.branchId, demand.durationMinutes)
        // With an analyst chosen, only that one is listed (co-analysts of the demand are not).
        const analysts = demand.demandAnalysts.map((link) => link.analyst).filter((a) => !analystId || a.id === analystId)
        for (const analyst of analysts.length ? analysts : [{ id: "", name: "Sem analista" }]) {
          const entry = totals.analysts.get(analyst.id) ?? { name: analyst.name, minutes: 0 }
          entry.minutes += demand.durationMinutes
          totals.analysts.set(analyst.id, entry)
        }
      }
      const inForce = contracts.filter((c) => c.startDate < monthEnd && (!c.endDate || c.endDate >= monthStart))
      for (const contract of inForce) {
        if (!isClosedScope(contract)) totalsOf(contract.client).contrato += contract.contractedHours
      }
      // A closed scope offers the month what earlier months left of it.
      const scopes = inForce.filter(isClosedScope)
      for (const clientId of new Set(scopes.map((c) => c.client.id))) {
        const own = scopes.filter((c) => c.client.id === clientId)
        const since = new Date(Math.min(...own.map((c) => c.startDate.getTime())))
        const usedMinutesBefore = scopeDemands.reduce(
          (sum, d) => (d.clientId === clientId && d.date >= since && d.date < monthStart ? sum + d.durationMinutes : sum),
          0
        )
        totalsOf(own[0].client).contrato += scopeBalanceBefore({ contracts: own, monthKey: key, usedMinutesBefore })
      }
      // Extra hours count for the month even when no contract row is in force (as in the totals).
      let unlisted = 0
      for (const extra of extras) {
        if (extra.period !== key) continue
        const totals = byClient.get(extra.contract.clientId)
        if (totals) totals.contrato += extra.hours
        else unlisted += extra.hours
      }

      const horas = round2(minutes / 60)
      const contrato = round2([...byClient.values()].reduce((sum, t) => sum + t.contrato, unlisted))
      const breakdown = [...byClient]
        .map(([clientId, t]) => {
          const clientHours = round2(t.minutes / 60)
          return {
            clientId,
            branches: branches[clientId] ?? [],
            client: t.client,
            color: t.color,
            horas: clientHours,
            contrato: round2(t.contrato),
            percentual: percentOf(clientHours, t.contrato),
            analysts: [...t.analysts.values()]
              .map((a) => ({ name: a.name, horas: round2(a.minutes / 60) }))
              .sort((a, b) => b.horas - a.horas || a.name.localeCompare(b.name, "pt-BR")),
          }
        })
        .sort((a, b) => b.horas - a.horas || a.client.localeCompare(b.client, "pt-BR"))
      return { month: label, horas, contrato, percentual: percentOf(horas, contrato), breakdown }
    })
  },

  /** SOAP calls per day and the latest calls of one client, by the same rule as the rest of the dashboard. */
  /** `range` filters the chart; the latest calls follow the period only when one is chosen (`filterRecent`), like the org-wide card. */
  async integrations(organizationId: string, clientId: string, range: InstantRange, filterRecent = true) {
    const scope = await dashboardIntegrationsService.soapScopeWhere(organizationId, [clientId])
    const [daily, recentLogs] = await Promise.all([
      dashboardIntegrationsService.getSoapDaily(organizationId, [clientId], range),
      prisma.soapLog.findMany({
        where: { ...scope, ...(filterRecent ? { createdAt: range } : {}) },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: { id: true, dataserver: true, process: true, method: true, status: true, duration: true, error: true, createdAt: true, user: { select: { name: true } } },
      }),
    ])
    return {
      chartData: daily.map((row) => ({ date: row.day, calls: row.ok + row.fail })),
      recentLogs,
    }
  },
}
