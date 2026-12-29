"use client"

import { useEffect, useState, type ReactNode } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  getClientIntegrations,
  getDashboardAnalysts,
  getDashboardContracts,
  getDashboardDistribution,
  getDashboardGeneral,
  getDashboardHours,
  getDashboardSoap,
  getDashboardStatus,
} from "@/actions/dashboard"
import { DashboardDataProvider, TabData, useTabData } from "@/components/dashboard/insights/use-insights"
import { DashboardCustomize } from "@/components/dashboard/dashboard-customize"
import { orderedIds, trend, type DashboardLayoutPreference } from "@/lib/dashboard-layout"
import { usePreference } from "@/providers/preferences-provider"
import { currentMonth, formatMonthLabel } from "@/lib/contract-usage"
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
import { useClientPeriod } from "@/hooks/use-period-filter"
import type { Period } from "@/lib/period"
import { ColorBadge } from "@/components/shared/color-badge"
import { ContractUsageBar } from "@/components/shared/contract-usage-bar"
import {
  USAGE_LEVEL_COLORS,
  USAGE_LEVEL_LABELS,
  USAGE_TONE_CLASSES,
  usagePercent,
  usageTone,
} from "@/lib/contract-usage"
import { cn } from "@/lib/utils"
import { PendingRegion } from "@/components/shared/pending-region"
import { ProjectDashboardTab, ProjectKpiCards } from "@/components/projects/dashboard/project-dashboard-tab"
import type { ProjectPortfolio } from "@/services/project-portfolio.service"
import { AnalystDashboardTab } from "@/components/analysts/dashboard/analyst-dashboard-tab"
import { ContractUsageYearChart } from "@/components/dashboard/contract-usage-year-chart"
import { loadOptions as loadDashboardOptions } from "@/components/dashboard/dashboard-options"
import { ClientSelect, type ClientSelectOption } from "@/components/shared/client-select"
import dynamic from "next/dynamic"
import { ClientHover, branchDemands, branchHours, branchTooltip } from "@/components/dashboard/client-tooltip"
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

interface DashboardClientProps {
  /** Visão Geral › Geral of `period`, rendered with the page. */
  general: Awaited<ReturnType<typeof getDashboardGeneral>>
  /** False when the user can't see the Analistas module. */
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

const EMPTY_STATS = {
  totalClients: 0,
  totalTbcs: 0,
  totalUsers: 0,
  clientCount: 0,
  todaySoapCalls: 0,
  failedToday: 0,
  successRate: 0,
  avgDuration: 0,
  medianDuration: 0,
  unidentifiedSoapCalls: 0,
}

type SoapData = Omit<Awaited<ReturnType<typeof getDashboardSoap>>, "chartClients" | "chartData"> & {
  chartClients?: { id: string; name: string; color: string }[]
  chartData: Record<string, string | number>[]
}

/** SOAP figures of one client's TBCs; mounted only while a client is picked. */
function ClientSoapData({
  clientId,
  period,
  children,
}: {
  clientId: string
  period: Period | null
  children: (data: SoapData | undefined, loading: boolean) => ReactNode
}) {
  const { data, loading } = useTabData(getClientIntegrations, { clientId, period })
  return children(data, loading)
}

const VALUE_SERIES: ChartSeries[] = [{ key: "value", name: "Quantidade" }]
const RANKING_SERIES: ChartSeries[] = [
  { key: "contratadas", name: "Horas contratadas", color: "var(--chart-1)" },
  { key: "gastas", name: "Horas gastas", color: "var(--chart-2)" },
]

export function DashboardClient(props: DashboardClientProps) {
  return (
    <DashboardDataProvider seed={[[getDashboardGeneral, props.period, props.general] as never]} version={props.general}>
      <DashboardContent {...props} />
    </DashboardDataProvider>
  )
}

function DashboardContent({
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
}: DashboardClientProps) {
  const { period, setPeriod } = useClientPeriod(initialPeriod)
  const router = useRouter()
  /** What the contract and analyst figures add up: a month, or the whole selected year. */
  const usageLabel = period && !period.month ? String(period.year) : formatMonthLabel(period?.month ? { year: period.year, month: period.month } : currentMonth())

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
  useEffect(() => {
    let alive = true
    loadDashboardOptions()
      .then((o) => alive && setIntegrationClients(o.clients.map((c) => ({ id: c.id, name: c.name, color: c.color }))))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])
  const byClient = integrationClient !== "all"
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

  const analystSeries: ChartSeries[] = [{ key: "value", name: "Quantidade", color: "var(--chart-1)" }]
  const clientSeries: ChartSeries[] = [{ key: "value", name: "Quantidade", color: "var(--chart-2)" }]

  /** Chart and latest executions of the SOAP tabs: everyone's, or the picked client's. */
  const soapData = (render: (data: SoapData | undefined, loading: boolean) => ReactNode) =>
    byClient ? (
      <ClientSoapData clientId={integrationClient} period={period}>{render}</ClientSoapData>
    ) : (
      <TabData fetcher={getDashboardSoap} period={period}>
        {({ data, loading }) => render(data, loading)}
      </TabData>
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
                    <TabData fetcher={getDashboardGeneral} period={period}>
                      {({ data, loading }) => {
                        const stats = data?.stats ?? EMPTY_STATS
                        const previousSoap = data?.previousSoap ?? { calls: 0, failures: 0, avgMs: 0 }
                        const callDays = data?.callDays ?? 0
                        // The chart has one entry per calendar day of the window, days without calls included.
                        const dailyAverage = callDays > 0 ? (data?.calls ?? 0) / callDays : 0
                        const nearLimit = data?.nearLimit ?? 0
                        const overdueTasks = projectPortfolio?.kpis.overdueTasks ?? 0
                        const attentionItems: AttentionItem[] = [
                          ...(data?.attention ?? []),
                          ...(nearLimit ? [{ id: "usage", tone: "warning" as const, href: "/operations/contracts", label: `${nearLimit} contrato(s) com 80% ou mais de consumo` }] : []),
                          ...(overdueTasks ? [{ id: "tasks", tone: "critical" as const, href: "/operations/projects", label: `${overdueTasks} tarefa(s) de projeto vencida(s)` }] : []),
                        ]
                        return (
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
                      <PendingRegion pending={loading && !data}>
                      <Card className="h-full">
                        <CardHeader className="flex flex-row items-center justify-between pb-2">
                          <CardTitle className="text-sm font-medium">Clientes Ativos</CardTitle>
                          <Building2 className="h-4 w-4 text-muted-foreground" />
                        </CardHeader>
                        <CardContent>
                          <div className="text-xl md:text-2xl font-bold">{stats.totalClients}</div>
                          <p className="text-xs text-muted-foreground">Total: {stats.clientCount}</p>
                        </CardContent>
                      </Card>
                      </PendingRegion>
                      </div>
                      <div {...block("kpi-tbcs")}>
                      <PendingRegion pending={loading && !data}>
                      <Card className="h-full">
                        <CardHeader className="flex flex-row items-center justify-between pb-2">
                          <CardTitle className="text-sm font-medium">TBCs Ativos</CardTitle>
                          <Server className="h-4 w-4 text-muted-foreground" />
                        </CardHeader>
                        <CardContent>
                          <div className="text-xl md:text-2xl font-bold">{stats.totalTbcs}</div>
                          <p className="text-xs text-muted-foreground">Conexões configuradas</p>
                        </CardContent>
                      </Card>
                      </PendingRegion>
                      </div>
                      <div {...block("kpi-users")}>
                      <PendingRegion pending={loading && !data}>
                      <Card className="h-full">
                        <CardHeader className="flex flex-row items-center justify-between pb-2">
                          <CardTitle className="text-sm font-medium">Usuários Ativos</CardTitle>
                          <Users className="h-4 w-4 text-muted-foreground" />
                        </CardHeader>
                        <CardContent>
                          <div className="text-xl md:text-2xl font-bold">{stats.totalUsers}</div>
                          <p className="text-xs text-muted-foreground">Cadastrados no sistema</p>
                        </CardContent>
                      </Card>
                      </PendingRegion>
                      </div>
                      <div {...block("kpi-calls")}>
                      <PendingRegion pending={loading}>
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
                      <PendingRegion pending={loading}>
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
                      <PendingRegion pending={loading}>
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
                      <PendingRegion pending={loading}>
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
                      <PendingRegion pending={loading}>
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
                              {callDays > 0
                                ? `Chamadas ÷ ${callDays} dias ${period ? "do período" : "(últimos 7)"}, com os dias sem chamada`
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
                        )
                      }}
                    </TabData>
                  ),
                },
                {
                  value: "contracts",
                  label: "Consumo de contratos",
                  content: (
                    <TabData fetcher={getDashboardContracts} period={period}>
                      {({ data, loading }) => {
                        const contractsUsage = data?.contractsUsage ?? []
                        return (
                    <div {...block("contracts")}>
                              <PendingRegion pending={loading}>
                                <Card>
                                  <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                                    <div>
                                      <CardTitle className="text-sm font-medium">
                                        Consumo dos Contratos — {usageLabel}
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
                                            usage={data?.contractBranches[c.clientId] ?? []}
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
                        )
                      }}
                    </TabData>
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
                          {soapData((data, loading) => (
                          <ChartCard
                            pending={loading}
                            title={`Integrações - ${period ? "Período Selecionado" : "Últimos 7 Dias"}`}
                            data={data?.chartData ?? []}
                            nameKey="date"
                            series={
                              !byClient && data?.chartClients?.length
                                ? data.chartClients.map((c) => ({ key: c.id, name: c.name, color: c.color, fixedColor: true }))
                                : [{ key: "calls", name: "Chamadas", color: "var(--chart-1)" }]
                            }
                            stacked
                            tooltipDetails={
                              byClient
                                ? undefined
                                : (index: number) => (
                                    <p className="flex justify-between gap-3 border-t px-3 py-1.5 font-medium">
                                      <span>Total</span>
                                      <span className="tabular-nums">{formatNumber(Number(data?.chartData[index]?.calls ?? 0))}</span>
                                    </p>
                                  )
                            }
                            kind={integrationsKind}
                            onKindChange={setIntegrationsKind}
                            allowedKinds={["line", "bar-v", "bar-h"]}
                            emptyMessage="Nenhum dado disponível"
                            height={300}
                            valueFormatter={formatNumber}
                          />
                          ))}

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
                          {soapData((data, loading) => (
                          <PendingRegion pending={loading}>
                            <Card className="h-full">
                              <CardHeader>
                                <CardTitle className="text-sm">Últimas Execuções SOAP</CardTitle>
                              </CardHeader>
                              <CardContent>
                                <ScrollArea className="h-[300px]">
                                  {!data?.recentLogs.length ? (
                                    <p className="text-sm text-muted-foreground text-center py-8">Nenhuma execução recente</p>
                                  ) : (
                                    <div className="space-y-3">
                                      {data.recentLogs.map((log) => (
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
                          ))}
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
                    <TabData fetcher={getDashboardStatus} period={null}>
                      {({ data, loading }) => (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                      <ChartCard
                        pending={loading}
                        title="Clientes por Status"
                        data={data?.clientStatusData ?? []}
                        nameKey="name"
                        series={VALUE_SERIES}
                        kind={clientStatusKind}
                        onKindChange={setClientStatusKind}
                        colorByIndex
                        emptyMessage="Nenhum cliente cadastrado"
                        valueFormatter={formatNumber}
                      />
                      <ChartCard
                        pending={loading}
                        title="TBCs por Status"
                        data={data?.tbcStatusData ?? []}
                        nameKey="name"
                        series={VALUE_SERIES}
                        kind={tbcStatusKind}
                        onKindChange={setTbcStatusKind}
                        colorByIndex
                        emptyMessage="Nenhum TBC cadastrado"
                        valueFormatter={formatNumber}
                      />
                      <ChartCard
                        pending={loading}
                        title="Filtros para backup por Status"
                        data={data?.filterStatusData ?? []}
                        nameKey="name"
                        series={VALUE_SERIES}
                        kind={filterStatusKind}
                        onKindChange={setFilterStatusKind}
                        colorByIndex
                        emptyMessage="Nenhum filtro para backup cadastrado"
                        valueFormatter={formatNumber}
                      />
                    </div>
                      )}
                    </TabData>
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
                      <TabData fetcher={getDashboardHours} period={period}>
                        {({ data, loading }) => (
                      <ChartCard
                        pending={loading}
                        title="Ranking de Clientes — Horas Gastas x Horas Contratadas"
                        data={data?.clientHoursRanking ?? []}
                        tooltipDetails={branchTooltip(data?.clientHoursRanking ?? [], (r) => data?.demandBranches[r.clientId] ?? [])}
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
                        )}
                      </TabData>

                      {/* Whole year, all clients or one (the period's month is ignored). */}
                      <ContractUsageYearChart year={period?.year ?? new Date().getFullYear()} />
                    </div>
                  ),
                },
                {
                  value: "distribution",
                  label: "Distribuição",
                  content: (
                    <TabData fetcher={getDashboardDistribution} period={period}>
                      {({ data, loading }) => (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <ChartCard
                        pending={loading}
                        title="Demandas por Status"
                        data={data?.demandsByStatus ?? []}
                        onSelect={openDemands("status", data?.demandsByStatus ?? [])}
                        nameKey="name"
                        series={VALUE_SERIES}
                        kind={demandsStatusKind}
                        onKindChange={setDemandsStatusKind}
                        colorKey="color"
                        emptyMessage="Nenhuma demanda cadastrada"
                        valueFormatter={formatNumber}
                      />
                      <ChartCard
                        pending={loading}
                        title="Demandas por Prioridade"
                        data={data?.demandsByPriority ?? []}
                        onSelect={openDemands("priority", data?.demandsByPriority ?? [])}
                        nameKey="name"
                        series={VALUE_SERIES}
                        kind={demandsPriorityKind}
                        onKindChange={setDemandsPriorityKind}
                        colorKey="color"
                        emptyMessage="Nenhuma demanda registrada"
                        valueFormatter={formatNumber}
                      />
                      <ChartCard
                        pending={loading}
                        title="Demandas por Tipo"
                        data={data?.demandsByType ?? []}
                        onSelect={openDemands("demandTypeId", data?.demandsByType ?? [])}
                        nameKey="name"
                        series={VALUE_SERIES}
                        kind={demandsTypeKind}
                        onKindChange={setDemandsTypeKind}
                        colorKey="color"
                        emptyMessage="Nenhuma demanda registrada"
                        valueFormatter={formatNumber}
                      />
                      <ChartCard
                        pending={loading}
                        title="Demandas por Tag"
                        data={data?.demandsByTag ?? []}
                        onSelect={openDemands("tagId", data?.demandsByTag ?? [])}
                        nameKey="name"
                        series={VALUE_SERIES}
                        kind={demandsTagKind}
                        onKindChange={setDemandsTagKind}
                        colorKey="color"
                        emptyMessage="Nenhuma demanda com tags"
                        valueFormatter={formatNumber}
                      />
                      <ChartCard
                        pending={loading}
                        title="Demandas por Analista"
                        data={data?.demandsByAnalyst ?? []}
                        onSelect={openDemands("analystId", data?.demandsByAnalyst ?? [])}
                        nameKey="name"
                        series={analystSeries}
                        kind={demandsAnalystKind}
                        onKindChange={setDemandsAnalystKind}
                        emptyMessage="Nenhuma demanda atribuída"
                        valueFormatter={formatNumber}
                      />
                      <ChartCard
                        pending={loading}
                        title="Demandas por Cliente"
                        data={data?.demandsByClient ?? []}
                        onSelect={openDemands("clientId", data?.demandsByClient ?? [])}
                        tooltipDetails={branchTooltip(data?.demandsByClient ?? [], (r) => data?.demandBranches[r.clientId] ?? [], branchDemands)}
                        nameKey="name"
                        series={clientSeries}
                        kind={demandsClientKind}
                        onKindChange={setDemandsClientKind}
                        colorKey="color"
                        emptyMessage="Nenhuma demanda registrada"
                        valueFormatter={formatNumber}
                      />
                      <ChartCard
                        pending={loading}
                        title="Sentenças Padrões por Categoria"
                        data={data?.sentencesByCategory ?? []}
                        nameKey="name"
                        series={VALUE_SERIES}
                        kind={sentencesKind}
                        onKindChange={setSentencesKind}
                        colorByIndex
                        emptyMessage="Nenhuma sentença cadastrada"
                        valueFormatter={formatNumber}
                      />
                    </div>
                      )}
                    </TabData>
                  ),
                },
                {
                  value: "volume",
                  label: "Volume e backlog",
                  content: (
                    <TabData fetcher={getDashboardContracts} period={period}>
                      {({ data }) => <DemandsInsights period={period} contractLevels={data?.contractsUsage.map((c) => c.level) ?? []} />}
                    </TabData>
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
                    <TabData fetcher={getDashboardAnalysts} period={period}>
                      {({ data, loading }) => <AnalystDashboardTab data={data ?? []} periodLabel={usageLabel} pending={loading} />}
                    </TabData>
                  ),
                },
              ]}
            />
          </TabsContent>
        )}

        {canSeeFinance && (
          <TabsContent value="finance" className="pt-4">
            <FinanceTab period={period} periodLabel={period ? (period.month ? `Mês selecionado` : `Ano ${period.year}`) : `Mês atual (${usageLabel})`} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  )
}
