import { toInstantRange } from "@/lib/app-time"
import { maskPayload } from "@/lib/client-report/mask"
import {
  REPORT_SECTION_LABELS,
  type ClientReport,
  type ReportBlock,
  type ReportSection,
  type ReportSectionId,
} from "@/lib/client-report/types"
import type { Month } from "@/lib/finance"
import { periodToDateRange } from "@/lib/period"
import { prisma } from "@/lib/prisma"
import type { RubeusLogRow } from "@/lib/rubeus-logs/types"
import { clientHealthService } from "@/services/client-health.service"
import { contractUsageService } from "@/services/contract-usage.service"
import { dashboardFinanceService } from "@/services/dashboard-finance.service"
import { dashboardIntegrationsService } from "@/services/dashboard-integrations.service"
import { rubeusLogStoreService } from "@/services/rubeus-log-store.service"
import { formatCurrency, formatDateOnly, formatDate, formatNumber } from "@/utils/format"
import { formatHours } from "@/lib/contract-usage"

/**
 * Data of the monthly report. A section is only built when the person has its grant, and no names of
 * people (students, requesters, analysts) go in.
 */

export type ReportAccess = {
  logs: boolean
  soap: boolean
  backups: boolean
  demands: boolean
  contracts: boolean
  finance: boolean
  analystScope: string | null
}

const ERROR_STATUS: Record<string, string> = {
  NEW: "Novo",
  ANALYSING: "Em análise",
  RESOLVED: "Resolvido",
  IGNORED: "Ignorado",
}
const DEMAND_STATUS: Record<string, string> = {
  PENDING: "Pendente",
  IN_PROGRESS: "Em andamento",
  COMPLETED: "Concluída",
  CANCELLED: "Cancelada",
}
const BAND: Record<string, string> = {
  healthy: "Saudável",
  attention: "Atenção",
  critical: "Crítico",
  no_data: "Sem dados",
}
const TOP_ERRORS = 15
const SAMPLES = 3
const DEMANDS_LISTED = 100
const MONTH_TITLE = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" })

const hours = formatHours
const table = (head: string[], rows: string[][], label?: string): ReportBlock => ({ kind: "table", head, rows, label })
const text = (value: string): ReportBlock => ({ kind: "text", text: value })
const isBinary = (content: string) =>
  content.includes("\u0000") || (content.slice(0, 2000).match(/�/g)?.length ?? 0) > 10

type Context = {
  organizationId: string
  clientId: string
  /** Date-only columns. */
  calendar: { gte: Date; lt: Date }
  /** Timestamps, in the app's time zone. */
  instants: { gte: Date; lt: Date }
  month: Month
  access: ReportAccess
  /** Narrows the demand figures to one filial. */
  branchId?: string
}

async function loadFigures({ organizationId, clientId, calendar, instants, month, access, branchId }: Context) {
  const demandWhere = {
    organizationId,
    clientId,
    deletedAt: null,
    date: calendar,
    ...(branchId ? { branchId } : {}),
    ...(access.analystScope ? { demandAnalysts: { some: { analystId: access.analystScope } } } : {}),
  }
  const previous = toInstantRange(
    periodToDateRange(
      month.month === 1 ? { year: month.year - 1, month: 12 } : { year: month.year, month: month.month - 1 }
    )!
  )
  const errorWhere = { organizationId, clientId, logTypeId: 1 }
  const [logs, previousErrors, soap, backups, demands, usage] = await Promise.all([
    access.logs
      ? prisma.rubeusLog.findMany({
          where: { ...errorWhere, createdAtRubeus: instants },
          select: { errorGroupId: true },
        })
      : [],
    access.logs ? prisma.rubeusLog.count({ where: { ...errorWhere, createdAtRubeus: previous } }) : 0,
    access.soap ? dashboardIntegrationsService.getSoapSummary(organizationId, [clientId], instants) : null,
    access.backups
      ? prisma.backupRun.groupBy({
          by: ["status"],
          where: { organizationId, filter: { clientId }, startedAt: instants },
          _count: true,
        })
      : null,
    access.demands
      ? prisma.demand.findMany({
          where: demandWhere,
          select: { name: true, date: true, status: true, durationMinutes: true },
          orderBy: { date: "asc" },
        })
      : null,
    access.contracts ? contractUsageService.getMonthlyUsage(organizationId, month, [clientId]) : null,
  ])
  const occurrences = new Map<string, number>()
  for (const log of logs)
    if (log.errorGroupId) occurrences.set(log.errorGroupId, (occurrences.get(log.errorGroupId) ?? 0) + 1)
  const groups = occurrences.size
    ? await prisma.rubeusErrorGroup.findMany({
        where: { organizationId, clientId, id: { in: [...occurrences.keys()] } },
      })
    : []
  groups.sort((a, b) => occurrences.get(b.id)! - occurrences.get(a.id)!)
  const runs = backups?.reduce((sum, row) => sum + row._count, 0) ?? 0
  return {
    errors: logs.length,
    previousErrors,
    occurrences,
    groups,
    newGroups: groups.filter((g) => g.firstSeenAt >= instants.gte).length,
    soap,
    backups: backups ? { runs, failures: backups.find((r) => r.status === "ERROR")?._count ?? 0 } : null,
    demands,
    contract: usage?.[0] ?? null,
  }
}

type Figures = Awaited<ReturnType<typeof loadFigures>>

async function samples({ organizationId, clientId, instants }: Context, figures: Figures): Promise<ReportBlock[]> {
  const blocks: ReportBlock[] = []
  for (const group of figures.groups) {
    if (blocks.length === SAMPLES) break
    const log = await prisma.rubeusLog.findFirst({
      where: {
        organizationId,
        clientId,
        errorGroupId: group.id,
        createdAtRubeus: instants,
        payload: { resultEnc: { not: null } },
      },
      select: { rubeusLogId: true, crmKey: true, row: true },
      orderBy: { createdAtRubeus: "desc" },
    })
    if (!log) continue
    const detail = await rubeusLogStoreService.getDetail(organizationId, clientId, log.rubeusLogId, log.crmKey)
    if (!detail?.result || isBinary(detail.result)) continue
    const person = detail.person_name ?? (log.row as unknown as RubeusLogRow).person_name
    const { code, lang } = maskPayload(detail.result, person)
    blocks.push({ kind: "code", label: `Retorno: ${group.title}`.slice(0, 140), code, lang })
  }
  return blocks
}

const BUILDERS: Record<
  ReportSectionId,
  (ctx: Context, figures: Figures, withSamples: boolean) => Promise<ReportBlock[] | null>
> = {
  async summary({ organizationId, clientId, access }, f) {
    const rows: string[][] = []
    if (access.logs)
      rows.push(["Erros na Rubeus", `${formatNumber(f.errors)} (${formatNumber(f.newGroups)} tipos novos)`])
    if (f.soap)
      rows.push([
        "Chamadas SOAP",
        f.soap.calls ? `${formatNumber(f.soap.calls)} (${formatNumber(f.soap.successRate ?? 0)}% de sucesso)` : "0",
      ])
    if (f.backups)
      rows.push([
        "Backups executados",
        `${formatNumber(f.backups.runs)} (${formatNumber(f.backups.failures)} com erro)`,
      ])
    if (f.demands)
      rows.push([
        "Demandas do mês",
        `${formatNumber(f.demands.length)} (${hours(f.demands.reduce((s, d) => s + d.durationMinutes, 0) / 60)})`,
      ])
    if (f.contract)
      rows.push(["Horas do contrato", `${hours(f.contract.usedHours)} de ${hours(f.contract.contractedHours)}`])
    const health = await clientHealthService.get(organizationId, clientId)
    const blocks: ReportBlock[] = []
    if (health.score !== null)
      blocks.push(text(`Saúde do cliente na data de geração: ${health.score} de 100 (${BAND[health.band]}).`))
    return [...blocks, table(["Indicador", "Valor"], rows)]
  },

  async errors(ctx, f, withSamples) {
    if (!ctx.access.logs) return null
    const resolved = await prisma.rubeusErrorGroupEvent.findMany({
      where: {
        group: { organizationId: ctx.organizationId, clientId: ctx.clientId },
        toStatus: "RESOLVED",
        createdAt: ctx.instants,
      },
      select: { group: { select: { title: true } } },
      distinct: ["groupId"],
    })
    const blocks: ReportBlock[] = [
      text(
        `${formatNumber(f.errors)} erros no mês (${formatNumber(f.previousErrors)} no mês anterior), de ${formatNumber(f.groups.length)} tipos diferentes, ${formatNumber(f.newGroups)} deles novos.`
      ),
    ]
    if (f.groups.length) {
      const categories = new Map<string, number>()
      for (const g of f.groups) {
        const name = g.categoriesTitle ?? "Sem categoria"
        categories.set(name, (categories.get(name) ?? 0) + f.occurrences.get(g.id)!)
      }
      blocks.push(
        table(
          ["Categoria", "Erros"],
          [...categories].sort((a, b) => b[1] - a[1]).map(([name, value]) => [name, formatNumber(value)]),
          "Por categoria"
        ),
        table(
          ["Erro", "Ocorrências", "Situação atual", "Visto pela primeira vez"],
          f.groups
            .slice(0, TOP_ERRORS)
            .map((g) => [
              g.title,
              formatNumber(f.occurrences.get(g.id)!),
              ERROR_STATUS[g.status],
              formatDate(g.firstSeenAt),
            ]),
          "Principais erros"
        )
      )
    }
    if (resolved.length)
      blocks.push({ kind: "list", label: "Resolvidos no mês", items: resolved.map((r) => r.group.title) })
    if (withSamples) blocks.push(...(await samples(ctx, f)))
    return blocks
  },

  async integrations(_ctx, f) {
    if (!f.soap && !f.backups) return null
    const blocks: ReportBlock[] = []
    if (f.soap) {
      blocks.push(
        table(
          ["Indicador", "Valor"],
          [
            ["Chamadas", formatNumber(f.soap.calls)],
            ["Falhas", formatNumber(f.soap.failures)],
            ["Taxa de sucesso", f.soap.calls ? `${formatNumber(f.soap.successRate ?? 0)}%` : "—"],
            ["Tempo médio", `${formatNumber(f.soap.avgMs)} ms`],
          ],
          "SOAP"
        )
      )
    }
    if (f.backups) {
      blocks.push(
        table(
          ["Indicador", "Valor"],
          [
            ["Execuções", formatNumber(f.backups.runs)],
            ["Com erro", formatNumber(f.backups.failures)],
          ],
          "Backups"
        )
      )
    }
    return blocks
  },

  async demands(_ctx, f) {
    if (!f.demands) return null
    if (!f.demands.length) return [text("Nenhuma demanda no mês.")]
    const rows = f.demands
      .slice(0, DEMANDS_LISTED)
      .map((d) => [formatDateOnly(d.date), d.name, DEMAND_STATUS[d.status] ?? d.status, hours(d.durationMinutes / 60)])
    const blocks = [table(["Data", "Demanda", "Situação", "Horas"], rows)]
    if (f.demands.length > DEMANDS_LISTED)
      blocks.push(text(`Mostrando ${DEMANDS_LISTED} de ${f.demands.length} demandas.`))
    return blocks
  },

  async contracts({ access }, f) {
    if (!access.contracts) return null
    if (!f.contract) return [text("Sem contrato com horas neste mês.")]
    return [
      table(
        ["Indicador", "Valor"],
        [
          ["Horas contratadas", hours(f.contract.contractedHours)],
          ["Horas utilizadas", hours(f.contract.usedHours)],
          ["Utilização", f.contract.percent === null ? "—" : `${formatNumber(Math.floor(f.contract.percent))}%`],
        ]
      ),
    ]
  },

  async finance({ organizationId, clientId, month, access }) {
    if (!access.finance) return null
    const { kpis } = await dashboardFinanceService.getInsights(organizationId, [clientId], [month], {
      includeCompanyExpenses: false,
    })
    return [
      table(
        ["Indicador", "Valor"],
        [
          ["Receita", formatCurrency(kpis.revenue)],
          ["Custo de analistas", formatCurrency(kpis.cost)],
          ["Despesas do cliente", formatCurrency(kpis.expenses)],
          ["Margem", formatCurrency(kpis.margin)],
        ]
      ),
    ]
  },
}

export const clientReportService = {
  async build(
    organizationId: string,
    client: { id: string; name: string },
    options: { month: Month; sections: ReportSectionId[]; samples: boolean; branch?: { id: string; name: string } | null },
    access: ReportAccess
  ): Promise<ClientReport> {
    const calendar = periodToDateRange(options.month)!
    const ctx: Context = {
      organizationId,
      clientId: client.id,
      calendar,
      instants: toInstantRange(calendar),
      month: options.month,
      access,
      branchId: options.branch?.id,
    }
    const figures = await loadFigures(ctx)
    const sections: ReportSection[] = []
    for (const id of options.sections) {
      const blocks = await BUILDERS[id](ctx, figures, options.samples)
      if (!blocks) continue
      sections.push({ id, title: REPORT_SECTION_LABELS[id], blocks })
    }
    return {
      title: `Relatório mensal: ${client.name}`,
      subtitle: `${MONTH_TITLE.format(calendar.gte)} · gerado em ${formatDate(new Date())}${options.branch ? ` · demandas da filial ${options.branch.name}` : ""}`,
      sections,
    }
  },
}
