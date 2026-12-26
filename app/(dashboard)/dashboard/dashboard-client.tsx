"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { DashboardCustomize } from "@/components/dashboard/dashboard-customize"
import { orderedIds, trend, type DashboardLayoutPreference } from "@/lib/dashboard-layout"
import { usePreference } from "@/providers/preferences-provider"
import type { AttentionItem } from "@/services/dashboard-attention.service"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import { SectionTabs } from "@/components/shared/section-tabs"
import { Tabs, TabsContent, ScrollableTabsList, TabsTrigger } from "@/components/ui/tabs"
import { Building2, Server, Users, Radio, AlertTriangle, Clock, Activity, BarChart3, FileClock } from "lucide-react"
import { formatDate, formatDuration, formatNumber, formatPercent, soapPath } from "@/utils/format"
import { ChartCard } from "@/components/shared/charts/chart-card"
import type { ChartKind, ChartSeries } from "@/components/shared/charts/chart-types"
import { PeriodSelect } from "@/components/shared/period-select"
import { usePeriodFilter } from "@/hooks/use-period-filter"
import type { Period } from "@/lib/period"
import { ColorBadge } from "@/components/shared/color-badge"
import { ContractUsageBar } from "@/components/shared/contract-usage-bar"
import {
  USAGE_LEVEL_COLORS,
  USAGE_LEVEL_LABELS,
  USAGE_TONE_CLASSES,
  usagePercent,
  usageTone,
  type UsageLevel,
} from "@/lib/contract-usage"
import { cn } from "@/lib/utils"
import { PendingRegion } from "@/components/shared/pending-region"
import { ProjectDashboardTab, ProjectKpiCards } from "@/components/projects/dashboard/project-dashboard-tab"
import type { ProjectPortfolio } from "@/services/project-portfolio.service"
import { AnalystDashboardTab } from "@/components/analysts/dashboard/analyst-dashboard-tab"
import { ContractUsageYearChart } from "@/components/dashboard/contract-usage-year-chart"
import { loadOptions as loadDashboardOptions } from "@/components/dashboard/dashboard-options"
import { getClientIntegrations } from "@/actions/dashboard"
import { ClientSelect, type ClientSelectOption } from "@/components/shared/client-select"
import type { AnalystUsageRow } from "@/services/analyst-dashboard.service"
import dynamic from "next/dynamic"
import { ClientHover, branchDemands, branchHours, branchTooltip } from "@/components/dashboard/client-tooltip"
import type { ClientBranchUsage } from "@/lib/client-branch-split"
import { formatHours } from "@/lib/contract-usage"
import { Skeleton } from "@/components/ui/skeleton"

// The new tabs are separate chunks: their code is only downloaded when the tab is opened.
const tabFallback = () => <Skeleton className="h-64 w-full" />
const TotvsSection = dynamic(() => import("@/components/dashboard/insights/integrations-insights").then((m) => m.TotvsSection), { ssr: false, loading: tabFallback })
const BackupsSection = dynamic(() => import("@/components/dashboard/insights/integrations-insights").then((m) => m.BackupsSection), { ssr: false, loading: tabFallback })
const BackgroundSection = dynamic(() => import("@/components/dashboard/insights/integrations-insights").then((m) => m.BackgroundSection), { ssr: false, loading: tabFallback })
const RubeusSection = dynamic(() => import("@/components/dashboard/insights/integrations-insights").then((m) => m.RubeusSection), { ssr: false, loading: tabFallback })
const OthersSection = dynamic(() => import("@/components/dashboard/insights/integrations-insights").then((m) => m.OthersSection), { ssr: false, loading: tabFallback })
const ClientsInsights = dynamic(() => import("@/components/dashboard/insights/clients-insights").then((m) => m.ClientsInsights), { ssr: false, loading: tabFallback })
const DemandsInsights = dynamic(() => import("@/components/dashboard/insights/demands-insights").then((m) => m.DemandsInsights), { ssr: false, loading: tabFallback })
const FinanceTab = dynamic(() => import("@/components/dashboard/insights/finance-tab").then((m) => m.FinanceTab), { ssr: false, loading: tabFallback })

type NamedValue = {
  name: string
  value: number
}

interface DashboardClientProps {
  stats: {
    totalClients: number
    totalTbcs: number
    totalUsers: number
    todaySoapCalls: number
    failedToday: number
    successRate: number
    avgDuration: number
    medianDuration: number
    unidentifiedSoapCalls: number
    clientCount: number
  }
  recentLogs: Array<{
    id: string
    dataserver: string | null
    process: string | null
    method: string | null
    status: number | null
    duration: number | null
    error: string | null
    createdAt: Date
    user?: { name: string } | null
  }>
  chartData: Array<{ date: string; calls: number; [clientId: string]: string | number }>
  chartClients: { id: string; name: string; color: string }[]
  clientStatusData: NamedValue[]
  tbcStatusData: NamedValue[]
  filterStatusData: NamedValue[]
  sentencesByCategory: NamedValue[]
  demandsByStatus: Array<NamedValue & { color: string }>
  demandsByPriority: Array<NamedValue & { color: string }>
  demandsByType: Array<NamedValue & { color: string }>
  demandsByTag: Array<NamedValue & { color: string }>
  demandsByAnalyst: NamedValue[]
  demandsByClient: Array<NamedValue & { color: string; clientId: string }>
  clientHoursRanking: Array<{ clientId: string; name: string; contratadas: number; gastas: number; color: string }>
  contractsUsage: Array<{
    clientId: string
    clientName: string
    clientColor: string
    usedHours: number
    contractedHours: number
    baseHours: number
    extraHours: number
    percent: number
    level: UsageLevel
  }>
  contractsUsageMonthLabel: string
  /** Demand figures per client and branch: of the selected period and of the contracts' month. */
  clientBranchUsage: { demands: ClientBranchUsage; contracts: ClientBranchUsage }
  analystsUsage: AnalystUsageRow[]
  /** False (and `analystsUsage` empty) when the user can't see the Analistas module. */
  canSeeAnalystsDashboard: boolean
  /** Revenue/cost/expenses/ROI tab: needs analysts, contracts and expenses read. */
  canSeeFinance: boolean
  /** Per-section access of the Integrações tab (the actions enforce the same grants). */
  canSeeSoapInsights: boolean
  canSeeBackupInsights: boolean
  canSeeIntegrationApi: boolean
  period: Period | null
  years: number[]
  monthsByYear: Record<number, number[]>
  /** Null when the user can't see Gestão de Projetos. */
  projectPortfolio: ProjectPortfolio | null
  today: string
  attention: AttentionItem[]
  /** SOAP figures of the period before the one shown. */
  previousSoap: { calls: number; failures: number; avgMs: number }
}

const KPI_BLOCKS = [
  { id: "kpi-clients", label: "Clientes Ativos" },
  { id: "kpi-tbcs", label: "TBCs Ativos" },
  { id: "kpi-users", label: "Usuários Ativos" },
  { id: "kpi-calls", label: "Integrações (chamadas SOAP)" },
  { id: "kpi-success", label: "Taxa de Sucesso" },
  { id: "kpi-failures", label: "Falhas" },
  { id: "kpi-time", label: "Tempo Médio" },
  { id: "kpi-daily", label: "Média diária" },
]

const VALUE_SERIES: ChartSeries[] = [{ key: "value", name: "Quantidade" }]
const RANKING_SERIES: ChartSeries[] = [
  { key: "contratadas", name: "Horas contratadas", color: "var(--chart-1)" },
  { key: "gastas", name: "Horas gastas", color: "var(--chart-2)" },
]

export function DashboardClient({
  stats,
  recentLogs,
  chartData,
  chartClients,
  clientStatusData,
  tbcStatusData,
  filterStatusData,
  sentencesByCategory,
  demandsByStatus,
  demandsByPriority,
  demandsByType,
  demandsByTag,
  demandsByAnalyst,
  demandsByClient,
  clientHoursRanking,
  contractsUsage,
  contractsUsageMonthLabel,
  clientBranchUsage,
  analystsUsage,
  canSeeAnalystsDashboard,
  canSeeFinance,
  canSeeSoapInsights,
  canSeeBackupInsights,
  canSeeIntegrationApi,
  period: initialPeriod,
  years,
  monthsByYear,
  projectPortfolio,
  today,
  attention,
  previousSoap,
}: DashboardClientProps) {
  const { period, setPeriod, isPending } = usePeriodFilter(initialPeriod)
  const router = useRouter()

  // Overview blocks: each user hides and reorders them ("Personalizar").
  const [layout, setLayout] = usePreference<DashboardLayoutPreference>("dashboard")
  const panelBlocks = [
    { id: "attention", label: "Precisa de atenção" },
    { id: "kpis", label: "Indicadores" },
    ...(projectPortfolio ? [{ id: "projects", label: "Indicadores de projetos" }] : []),
    { id: "contracts", label: "Consumo dos contratos" },
  ]
  const blockGroups = [
    { title: "Painéis", blocks: panelBlocks },
    { title: "Indicadores", blocks: KPI_BLOCKS },
  ]
  const blockOrder = blockGroups.flatMap((group) => orderedIds(group.blocks.map((b) => b.id), layout))
  const block = (id: string) => ({ className: "[&>*]:h-full", style: { order: blockOrder.indexOf(id) }, hidden: layout?.hidden.includes(id) })
  const versus = (current: number, previous: number) => {
    const change = trend(current, previous)
    return change ? ` · ${change} vs. ${period ? "período anterior" : "ontem"}` : ""
  }

  const nearLimit = contractsUsage.filter((c) => c.percent >= 80).length
  const overdueTasks = projectPortfolio?.kpis.overdueTasks ?? 0
  const attentionItems: AttentionItem[] = [
    ...attention,
    ...(nearLimit ? [{ id: "usage", tone: "warning" as const, href: "/operations/contracts", label: `${nearLimit} contrato(s) com 80% ou mais de consumo` }] : []),
    ...(overdueTasks ? [{ id: "tasks", tone: "critical" as const, href: "/operations/projects", label: `${overdueTasks} tarefa(s) de projeto vencida(s)` }] : []),
  ]

  /** The demands list, filtered to what a demand chart's bar or slice counts. */
  const openDemands = (param: string, rows: object[]) => (index: number) => {
    const row = rows[index] as { key?: string; clientId?: string } | undefined
    const value = row?.key ?? row?.clientId
    if (!value) return
    const query = new URLSearchParams({ [param]: value })
    if (period) query.set("year", String(period.year))
    if (period?.month) query.set("month", String(period.month))
    router.push(`/operations/demands?${query}`)
  }

  const [integrationsKind, setIntegrationsKind] = useState<ChartKind>("bar-v")

  // Integrações: "Todos" uses the org-wide stats; a client shows only its TBCs' SOAP calls.
  const [integrationClient, setIntegrationClient] = useState("all")
  const [integrationClients, setIntegrationClients] = useState<ClientSelectOption[]>([])
  const [clientIntegrations, setClientIntegrations] = useState<{ key: string; chartData: typeof chartData; recentLogs: typeof recentLogs } | null>(null)
  // Primitives: `period` is a new object on every render when it comes from the URL.
  const periodYear = period?.year
  const periodMonth = period?.month
  const integrationKey = `${integrationClient}|${periodYear ?? ""}-${periodMonth ?? ""}`
  useEffect(() => {
    let alive = true
    loadDashboardOptions()
      .then((o) => alive && setIntegrationClients(o.clients.map((c) => ({ id: c.id, name: c.name, color: c.color }))))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])
  useEffect(() => {
    if (integrationClient === "all") return
    let alive = true
    const key = `${integrationClient}|${periodYear ?? ""}-${periodMonth ?? ""}`
    getClientIntegrations({ clientId: integrationClient, period: periodYear ? { year: periodYear, month: periodMonth } : null })
      .then((data) => alive && setClientIntegrations({ key, ...data }))
      .catch(() => alive && setClientIntegrations({ key, chartData: [], recentLogs: [] }))
    return () => {
      alive = false
    }
  }, [integrationClient, periodYear, periodMonth])
  const byClient = integrationClient !== "all"
  const integrationsLoading = isPending || (byClient && clientIntegrations?.key !== integrationKey)
  const shownChartData: Record<string, string | number>[] = byClient ? (clientIntegrations?.key === integrationKey ? clientIntegrations.chartData : []) : chartData
  const shownRecentLogs = byClient ? (clientIntegrations?.key === integrationKey ? clientIntegrations.recentLogs : []) : recentLogs
  const [clientStatusKind, setClientStatusKind] = useState<ChartKind>("pie")
  const [tbcStatusKind, setTbcStatusKind] = useState<ChartKind>("pie")
  const [filterStatusKind, setFilterStatusKind] = useState<ChartKind>("pie")
  const [sentencesKind, setSentencesKind] = useState<ChartKind>("pie")
  const [demandsStatusKind, setDemandsStatusKind] = useState<ChartKind>("pie")
  const [demandsPriorityKind, setDemandsPriorityKind] = useState<ChartKind>("donut")
  const [demandsTypeKind, setDemandsTypeKind] = useState<ChartKind>("pie")
  const [demandsTagKind, setDemandsTagKind] = useState<ChartKind>("pie")
  const [demandsAnalystKind, setDemandsAnalystKind] = useState<ChartKind>("donut")
  const [demandsClientKind, setDemandsClientKind] = useState<ChartKind>("bar-h")
  const [rankingKind, setRankingKind] = useState<ChartKind>("bar-h")
  const [rankingMeasure, setRankingMeasure] = useState<string>("gastas")

  // The chart has one entry per calendar day of the window, days without calls included.
  const dailyAverage = chartData.length > 0 ? chartData.reduce((a, b) => a + b.calls, 0) / chartData.length : 0

  const analystSeries: ChartSeries[] = [{ key: "value", name: "Quantidade", color: "var(--chart-1)" }]
  const clientSeries: ChartSeries[] = [{ key: "value", name: "Quantidade", color: "var(--chart-2)" }]

  // Stacked by client, to show who made the requests; a single series when one client is picked.
  const integrationSeries: ChartSeries[] =
    !byClient && chartClients.length > 0
      ? chartClients.map((c) => ({ key: c.id, name: c.name, color: c.color, fixedColor: true }))
      : [{ key: "calls", name: "Chamadas", color: "var(--chart-1)" }]

  // With one column per client, the balloon lists each one and closes with the day's total.
  const integrationTotal = byClient
    ? undefined
    : (index: number) => (
        <p className="flex justify-between gap-3 border-t px-3 py-1.5 font-medium">
          <span>Total</span>
          <span className="tabular-nums">{formatNumber(Number(shownChartData[index]?.calls ?? 0))}</span>
        </p>
      )

  return (
    <div className="p-4 md:p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold">Dashboard</h1>
          <p className="text-sm text-muted-foreground">Monitoramento do sistema de integração TOTVS RM</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DashboardCustomize groups={blockGroups} preference={layout} onChange={setLayout} />
          <PeriodSelect years={years} monthsByYear={monthsByYear} value={period} onChange={setPeriod} />
        </div>
      </div>

      <Tabs defaultValue="overview">
        <ScrollableTabsList>
          <TabsTrigger value="overview">Visão Geral</TabsTrigger>
          <TabsTrigger value="integrations">Integrações</TabsTrigger>
          <TabsTrigger value="clients">Clientes/TBCs/Filtros para backup</TabsTrigger>
          <TabsTrigger value="demands">Demandas</TabsTrigger>
          {projectPortfolio && <TabsTrigger value="projects">Projetos</TabsTrigger>}
          {canSeeAnalystsDashboard && <TabsTrigger value="analysts">Analistas</TabsTrigger>}
          {canSeeFinance && <TabsTrigger value="finance">Financeiro</TabsTrigger>}
        </ScrollableTabsList>

        <TabsContent value="overview" className="pt-4">
            <SectionTabs
              keepMounted={false}
              sections={[
                {
                  value: "general",
                  label: "Geral",
                  content: (
                    <div className="flex flex-col gap-4">
                    <div {...block("attention")}>
                      {attentionItems.length > 0 && (
                        <Card>
                          <CardHeader className="pb-2">
                            <CardTitle className="text-sm font-medium">Precisa de atenção</CardTitle>
                          </CardHeader>
                          <CardContent className="flex flex-col gap-1">
                            {attentionItems.map((item) => (
                              <Link key={item.id} href={item.href} className="flex items-center gap-2 text-sm hover:underline">
                                <AlertTriangle className={cn("h-4 w-4 shrink-0", item.tone === "critical" ? "text-destructive" : "text-amber-500")} />
                                {item.label}
                              </Link>
                            ))}
                          </CardContent>
                        </Card>
                      )}
                    </div>
                    <div {...block("kpis")}>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
                      <div {...block("kpi-clients")}>
                      <Card>
                        <CardHeader className="flex flex-row items-center justify-between pb-2">
                          <CardTitle className="text-sm font-medium">Clientes Ativos</CardTitle>
                          <Building2 className="h-4 w-4 text-muted-foreground" />
                        </CardHeader>
                        <CardContent>
                          <div className="text-xl md:text-2xl font-bold">{stats.totalClients}</div>
                          <p className="text-xs text-muted-foreground">Total: {stats.clientCount}</p>
                        </CardContent>
                      </Card>
                      </div>
                      <div {...block("kpi-tbcs")}>
                      <Card>
                        <CardHeader className="flex flex-row items-center justify-between pb-2">
                          <CardTitle className="text-sm font-medium">TBCs Ativos</CardTitle>
                          <Server className="h-4 w-4 text-muted-foreground" />
                        </CardHeader>
                        <CardContent>
                          <div className="text-xl md:text-2xl font-bold">{stats.totalTbcs}</div>
                          <p className="text-xs text-muted-foreground">Conexões configuradas</p>
                        </CardContent>
                      </Card>
                      </div>
                      <div {...block("kpi-users")}>
                      <Card>
                        <CardHeader className="flex flex-row items-center justify-between pb-2">
                          <CardTitle className="text-sm font-medium">Usuários Ativos</CardTitle>
                          <Users className="h-4 w-4 text-muted-foreground" />
                        </CardHeader>
                        <CardContent>
                          <div className="text-xl md:text-2xl font-bold">{stats.totalUsers}</div>
                          <p className="text-xs text-muted-foreground">Cadastrados no sistema</p>
                        </CardContent>
                      </Card>
                      </div>
                      <div {...block("kpi-calls")}>
                      <PendingRegion pending={isPending}>
                        <Card className="h-full">
                          <CardHeader className="flex flex-row items-center justify-between pb-2">
                            <CardTitle className="text-sm font-medium">Integrações {period ? "no Período" : "Hoje"}</CardTitle>
                            <Radio className="h-4 w-4 text-muted-foreground" />
                          </CardHeader>
                          <CardContent>
                            <div className="text-xl md:text-2xl font-bold">{formatNumber(stats.todaySoapCalls)}</div>
                            <p className="text-xs text-muted-foreground">Chamadas SOAP{versus(stats.todaySoapCalls, previousSoap.calls)}</p>
                          </CardContent>
                        </Card>
                      </PendingRegion>
                      </div>
                      <div {...block("kpi-success")}>
                      <PendingRegion pending={isPending}>
                        <Card className="h-full">
                          <CardHeader className="flex flex-row items-center justify-between pb-2">
                            <CardTitle className="text-sm font-medium">Taxa de Sucesso</CardTitle>
                            <Activity className="h-4 w-4 text-muted-foreground" />
                          </CardHeader>
                          <CardContent>
                            <div className="text-xl md:text-2xl font-bold" style={{ color: "var(--chart-good)" }}>
                              {stats.todaySoapCalls > 0 ? formatPercent(stats.successRate) : "—"}
                            </div>
                            <p className="text-xs text-muted-foreground">{period ? "No período" : "Hoje"}</p>
                          </CardContent>
                        </Card>
                      </PendingRegion>
                      </div>
                      <div {...block("kpi-failures")}>
                      <PendingRegion pending={isPending}>
                        <Card className="h-full">
                          <CardHeader className="flex flex-row items-center justify-between pb-2">
                            <CardTitle className="text-sm font-medium">Falhas {period ? "no Período" : "Hoje"}</CardTitle>
                            <AlertTriangle className="h-4 w-4 text-muted-foreground" />
                          </CardHeader>
                          <CardContent>
                            <div className="text-xl md:text-2xl font-bold" style={{ color: "var(--chart-critical)" }}>
                              {stats.failedToday}
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {stats.failedToday > 0 ? "Revisar integrações" : "Nenhuma falha"}
                              {versus(stats.failedToday, previousSoap.failures)}
                            </p>
                          </CardContent>
                        </Card>
                      </PendingRegion>
                      </div>
                      <div {...block("kpi-time")}>
                      <PendingRegion pending={isPending}>
                        <Card className="h-full">
                          <CardHeader className="flex flex-row items-center justify-between pb-2">
                            <CardTitle className="text-sm font-medium">Tempo Médio</CardTitle>
                            <Clock className="h-4 w-4 text-muted-foreground" />
                          </CardHeader>
                          <CardContent>
                            <div className="text-xl md:text-2xl font-bold">{formatDuration(stats.avgDuration)}</div>
                            <p className="text-xs text-muted-foreground">Mediana {formatDuration(stats.medianDuration)} · resposta SOAP{versus(stats.avgDuration, previousSoap.avgMs)}</p>
                          </CardContent>
                        </Card>
                      </PendingRegion>
                      </div>
                      <div {...block("kpi-daily")}>
                      <PendingRegion pending={isPending}>
                        <Card className="h-full">
                          <CardHeader className="flex flex-row items-center justify-between pb-2">
                            <CardTitle className="text-sm font-medium">Média diária</CardTitle>
                            <BarChart3 className="h-4 w-4 text-muted-foreground" />
                          </CardHeader>
                          <CardContent>
                            <div className="text-xl md:text-2xl font-bold">
                              {formatNumber(dailyAverage)}/dia
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {chartData.length > 0
                                ? `Chamadas ÷ ${chartData.length} dias ${period ? "do período" : "(últimos 7)"}, com os dias sem chamada`
                                : "Sem chamadas no período"}
                            </p>
                          </CardContent>
                        </Card>
                      </PendingRegion>
                      </div>
                    </div>

                    <p className="mt-2 text-xs text-muted-foreground">
                      Números SOAP dos clientes que você acessa.
                      {stats.unidentifiedSoapCalls > 0 &&
                        ` ${formatNumber(stats.unidentifiedSoapCalls)} chamadas sem cliente identificado ficam de fora.`}
                    </p>
                    </div>

                    {projectPortfolio && (
                      <div {...block("projects")}>
                        <ProjectKpiCards data={projectPortfolio} />
                      </div>
                    )}
                    </div>
                  ),
                },
                {
                  value: "contracts",
                  label: "Consumo de contratos",
                  content: (
                    <div {...block("contracts")}>
                              <PendingRegion pending={isPending}>
                                <Card>
                                  <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                                    <div>
                                      <CardTitle className="text-sm font-medium">
                                        Consumo dos Contratos — {contractsUsageMonthLabel}
                                      </CardTitle>
                                      <p className="text-xs text-muted-foreground">
                                        Contratos vinculados a você, do maior para o menor consumo
                                      </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      {contractsUsage.length > 0 && <Badge variant="outline">{contractsUsage.length}</Badge>}
                                      <FileClock className="h-4 w-4 text-muted-foreground" />
                                    </div>
                                  </CardHeader>
                                  <CardContent>
                                    {contractsUsage.length === 0 ? (
                                      <p className="py-4 text-center text-sm text-muted-foreground">Nenhum contrato vigente vinculado</p>
                                    ) : (
                                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                                        {contractsUsage.map((c) => (
                                          <ClientHover
                                            key={c.clientId}
                                            clientId={c.clientId}
                                            name={c.clientName}
                                            color={c.clientColor}
                                            metrics={[
                                              ["Usado", formatHours(c.usedHours)],
                                              ["Contratado", formatHours(c.contractedHours)],
                                              ["Consumo", formatPercent(c.percent)],
                                              ...(c.extraHours ? ([["Franquia", formatHours(c.baseHours)], ["Extras", formatHours(c.extraHours)]] as [string, string][]) : []),
                                            ]}
                                            usage={clientBranchUsage.contracts[c.clientId] ?? []}
                                            format={(slice) =>
                                              c.contractedHours > 0 ? `${branchHours(slice)} · ${formatPercent(usagePercent(slice.minutes / 60, c.contractedHours))}` : branchHours(slice)
                                            }
                                          >
                                          <Link
                                            href="/operations/contracts"
                                            className={cn(
                                              "flex flex-col gap-2 surface p-3 transition-opacity hover:opacity-80",
                                              USAGE_TONE_CLASSES[usageTone(c.percent)]
                                            )}
                                          >
                                            <div className="flex items-center justify-between gap-2">
                                              <ColorBadge label={c.clientName} color={c.clientColor} solid />
                                              <ColorBadge label={USAGE_LEVEL_LABELS[c.level]} color={USAGE_LEVEL_COLORS[c.level]} />
                                            </div>
                                            <ContractUsageBar
                                              usedHours={c.usedHours}
                                              contractedHours={c.contractedHours}
                                              percent={c.percent}
                                              level={c.level}
                                            />
                                          </Link>
                                          </ClientHover>
                                        ))}
                                      </div>
                                    )}
                                  </CardContent>
                                </Card>
                              </PendingRegion>
                              </div>
                  ),
                },
              ]}
            />
        </TabsContent>

        <TabsContent value="integrations" className="pt-4 space-y-4">
            <SectionTabs
              keepMounted={false}
              sections={[
                {
                  value: "soap",
                  label: "SOAP",
                  items: [
                    {
                      value: "chart",
                      label: "Gráfico",
                      content: (
                        <div className="space-y-4">
                          <div className="w-full md:w-80">
                            <ClientSelect
                              searchable
                              clients={integrationClients}
                              value={integrationClient === "all" ? "" : integrationClient}
                              onValueChange={(v) => setIntegrationClient(v || "all")}
                              emptyLabel="Todos os clientes"
                            />
                          </div>
                          <ChartCard
                            pending={integrationsLoading}
                            title={`Integrações - ${period ? "Período Selecionado" : "Últimos 7 Dias"}`}
                            data={shownChartData}
                            nameKey="date"
                            series={integrationSeries}
                            stacked
                            tooltipDetails={integrationTotal}
                            kind={integrationsKind}
                            onKindChange={setIntegrationsKind}
                            allowedKinds={["line", "bar-v", "bar-h"]}
                            emptyMessage="Nenhum dado disponível"
                            height={300}
                            valueFormatter={formatNumber}
                          />
                        </div>
                      ),
                    },
                    {
                      value: "executions",
                      label: "Últimas execuções",
                      content: (
                        <div className="space-y-4">
                          <div className="w-full md:w-80">
                            <ClientSelect
                              searchable
                              clients={integrationClients}
                              value={integrationClient === "all" ? "" : integrationClient}
                              onValueChange={(v) => setIntegrationClient(v || "all")}
                              emptyLabel="Todos os clientes"
                            />
                          </div>
                          <PendingRegion pending={integrationsLoading}>
                            <Card className="h-full">
                              <CardHeader>
                                <CardTitle className="text-sm">Últimas Execuções SOAP</CardTitle>
                              </CardHeader>
                              <CardContent>
                                <ScrollArea className="h-[300px]">
                                  {shownRecentLogs.length === 0 ? (
                                    <p className="text-sm text-muted-foreground text-center py-8">Nenhuma execução recente</p>
                                  ) : (
                                    <div className="space-y-3">
                                      {shownRecentLogs.map((log) => (
                                        <div key={log.id} className="flex items-center justify-between border-b pb-2 last:border-0">
                                          <div className="flex-1 min-w-0">
                                            <p className="text-sm truncate" title={soapPath(log.dataserver, log.process)}>
                                              {soapPath(log.dataserver, log.process)}
                                            </p>
                                            <p className="text-xs text-muted-foreground">
                                              {log.method} • {log.user?.name || "Sistema"} • {formatDate(log.createdAt)}
                                            </p>
                                          </div>
                                          <div className="ml-2 flex shrink-0 items-center gap-2">
                                            {log.duration && (
                                              <span className="text-xs text-muted-foreground">{formatDuration(log.duration)}</span>
                                            )}
                                            <Badge
                                              variant={
                                                log.error ? "destructive" : log.status && log.status < 400 ? "default" : "secondary"
                                              }
                                            >
                                              {log.error ? "Erro" : log.status || "OK"}
                                            </Badge>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </ScrollArea>
                              </CardContent>
                            </Card>
                          </PendingRegion>
                        </div>
                      ),
                    },
                  ],
                },
                ...(canSeeSoapInsights
                  ? [
                      {
                        value: "totvs",
                        label: "TOTVS RM",
                        content: (
                          <TotvsSection period={period} />
                        ),
                      },
                    ]
                  : []),
                ...(canSeeBackupInsights
                  ? [
                      {
                        value: "backups",
                        label: "Backups de sentenças",
                        content: (
                          <BackupsSection period={period} />
                        ),
                      },
                    ]
                  : []),
                ...(canSeeIntegrationApi
                  ? [
                      {
                        value: "background",
                        label: "Processos, e-mails e fichas",
                        content: (
                          <BackgroundSection period={period} />
                        ),
                      },
                    ]
                  : []),
                ...(canSeeIntegrationApi
                  ? [
                      {
                        value: "rubeus",
                        label: "Rubeus",
                        content: (
                          <RubeusSection period={period} />
                        ),
                      },
                    ]
                  : []),
                ...(canSeeIntegrationApi
                  ? [
                      {
                        value: "others",
                        label: "Outras integrações",
                        content: (
                          <OthersSection period={period} />
                        ),
                      },
                    ]
                  : []),
              ]}
            />
        </TabsContent>

        <TabsContent value="clients" className="pt-4 space-y-4">
            <SectionTabs
              keepMounted={false}
              sections={[
                {
                  value: "status",
                  label: "Situação atual",
                  content: (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                      <ChartCard
                        title="Clientes por Status"
                        data={clientStatusData}
                        nameKey="name"
                        series={VALUE_SERIES}
                        kind={clientStatusKind}
                        onKindChange={setClientStatusKind}
                        colorByIndex
                        emptyMessage="Nenhum cliente cadastrado"
                        valueFormatter={formatNumber}
                      />
                      <ChartCard
                        title="TBCs por Status"
                        data={tbcStatusData}
                        nameKey="name"
                        series={VALUE_SERIES}
                        kind={tbcStatusKind}
                        onKindChange={setTbcStatusKind}
                        colorByIndex
                        emptyMessage="Nenhum TBC cadastrado"
                        valueFormatter={formatNumber}
                      />
                      <ChartCard
                        title="Filtros para backup por Status"
                        data={filterStatusData}
                        nameKey="name"
                        series={VALUE_SERIES}
                        kind={filterStatusKind}
                        onKindChange={setFilterStatusKind}
                        colorByIndex
                        emptyMessage="Nenhum filtro para backup cadastrado"
                        valueFormatter={formatNumber}
                      />
                    </div>
                  ),
                },
                {
                  value: "records",
                  label: "Cadastros e backups",
                  content: (
                    <ClientsInsights />
                  ),
                },
              ]}
            />
        </TabsContent>

        <TabsContent value="demands" className="pt-4 space-y-4">
            <SectionTabs
              keepMounted={false}
              sections={[
                {
                  value: "hours",
                  label: "Horas e contratos",
                  content: (
                    <div className="space-y-4">
                      <ChartCard
                        pending={isPending}
                        title="Ranking de Clientes — Horas Gastas x Horas Contratadas"
                        data={clientHoursRanking}
                        tooltipDetails={branchTooltip(clientHoursRanking, (r) => clientBranchUsage.demands[r.clientId] ?? [])}
                        nameKey="name"
                        series={RANKING_SERIES}
                        kind={rankingKind}
                        onKindChange={setRankingKind}
                        colorKey="color"
                        measure={rankingMeasure}
                        onMeasureChange={setRankingMeasure}
                        emptyMessage="Nenhum contrato ou demanda registrada"
                        height={300}
                        valueFormatter={formatHours}
                      />

                      {/* Whole year, all clients or one (the period's month is ignored). */}
                      <ContractUsageYearChart year={period?.year ?? new Date().getFullYear()} />
                    </div>
                  ),
                },
                {
                  value: "distribution",
                  label: "Distribuição",
                  content: (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <ChartCard
                        pending={isPending}
                        title="Demandas por Status"
                        data={demandsByStatus}
                        onSelect={openDemands("status", demandsByStatus)}
                        nameKey="name"
                        series={VALUE_SERIES}
                        kind={demandsStatusKind}
                        onKindChange={setDemandsStatusKind}
                        colorKey="color"
                        emptyMessage="Nenhuma demanda cadastrada"
                        valueFormatter={formatNumber}
                      />
                      <ChartCard
                        pending={isPending}
                        title="Demandas por Prioridade"
                        data={demandsByPriority}
                        onSelect={openDemands("priority", demandsByPriority)}
                        nameKey="name"
                        series={VALUE_SERIES}
                        kind={demandsPriorityKind}
                        onKindChange={setDemandsPriorityKind}
                        colorKey="color"
                        emptyMessage="Nenhuma demanda registrada"
                        valueFormatter={formatNumber}
                      />
                      <ChartCard
                        pending={isPending}
                        title="Demandas por Tipo"
                        data={demandsByType}
                        onSelect={openDemands("demandTypeId", demandsByType)}
                        nameKey="name"
                        series={VALUE_SERIES}
                        kind={demandsTypeKind}
                        onKindChange={setDemandsTypeKind}
                        colorKey="color"
                        emptyMessage="Nenhuma demanda registrada"
                        valueFormatter={formatNumber}
                      />
                      <ChartCard
                        pending={isPending}
                        title="Demandas por Tag"
                        data={demandsByTag}
                        onSelect={openDemands("tagId", demandsByTag)}
                        nameKey="name"
                        series={VALUE_SERIES}
                        kind={demandsTagKind}
                        onKindChange={setDemandsTagKind}
                        colorKey="color"
                        emptyMessage="Nenhuma demanda com tags"
                        valueFormatter={formatNumber}
                      />
                      <ChartCard
                        pending={isPending}
                        title="Demandas por Analista"
                        data={demandsByAnalyst}
                        onSelect={openDemands("analystId", demandsByAnalyst)}
                        nameKey="name"
                        series={analystSeries}
                        kind={demandsAnalystKind}
                        onKindChange={setDemandsAnalystKind}
                        emptyMessage="Nenhuma demanda atribuída"
                        valueFormatter={formatNumber}
                      />
                      <ChartCard
                        pending={isPending}
                        title="Demandas por Cliente"
                        data={demandsByClient}
                        onSelect={openDemands("clientId", demandsByClient)}
                        tooltipDetails={branchTooltip(demandsByClient, (r) => clientBranchUsage.demands[r.clientId] ?? [], branchDemands)}
                        nameKey="name"
                        series={clientSeries}
                        kind={demandsClientKind}
                        onKindChange={setDemandsClientKind}
                        colorKey="color"
                        emptyMessage="Nenhuma demanda registrada"
                        valueFormatter={formatNumber}
                      />
                      <ChartCard
                        title="Sentenças Padrões por Categoria"
                        data={sentencesByCategory}
                        nameKey="name"
                        series={VALUE_SERIES}
                        kind={sentencesKind}
                        onKindChange={setSentencesKind}
                        colorByIndex
                        emptyMessage="Nenhuma sentença cadastrada"
                        valueFormatter={formatNumber}
                      />
                    </div>
                  ),
                },
                {
                  value: "volume",
                  label: "Volume e backlog",
                  content: (
                    <DemandsInsights period={period} contractLevels={contractsUsage.map((c) => c.level)} />
                  ),
                },
              ]}
            />
        </TabsContent>

        {projectPortfolio && (
          <TabsContent value="projects" className="pt-4">
            <ProjectDashboardTab data={projectPortfolio} today={today} />
          </TabsContent>
        )}

        {canSeeAnalystsDashboard && (
          <TabsContent value="analysts" className="pt-4">
            <SectionTabs
              keepMounted={false}
              sections={[
                {
                  value: "year",
                  label: "Consumo no ano",
                  content: (
                    <ContractUsageYearChart year={period?.year ?? new Date().getFullYear()} withAnalyst />
                  ),
                },
                {
                  value: "team",
                  label: "Analistas",
                  content: (
                    <AnalystDashboardTab data={analystsUsage} periodLabel={contractsUsageMonthLabel} pending={isPending} />
                  ),
                },
              ]}
            />
          </TabsContent>
        )}

        {canSeeFinance && (
          <TabsContent value="finance" className="pt-4">
            <FinanceTab period={period} periodLabel={period ? (period.month ? `Mês selecionado` : `Ano ${period.year}`) : `Mês atual (${contractsUsageMonthLabel})`} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  )
}
