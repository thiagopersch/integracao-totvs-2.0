"use client"

// The tabs of the client dashboard. Each one loads its own data when it is opened.

import Link from "next/link"
import { CalendarDays, FileSignature, History, ScrollText } from "lucide-react"
import { Button } from "@/components/ui/button"
import { StatCardsSkeleton } from "@/components/shared/skeletons"
import { HeatmapCard } from "@/components/shared/charts/heatmap-card"
import {
  ChartGrid,
  InsightChart,
  InsightsError,
  KpiCard,
  KpiGrid,
  LazySection,
  SectionTitle,
} from "@/components/dashboard/insights/insight-parts"
import { useInsights } from "@/components/dashboard/insights/use-insights"
import { brl, FAIL_COLOR, hoursLabel, ms, OK_COLOR, percent, WARN_COLOR } from "@/components/dashboard/insights/format"
import {
  getClientDashboardContracts,
  getClientDashboardDemands,
  getClientDashboardFinance,
  getClientDashboardHealth,
  getClientDashboardIntegrations,
  getClientDashboardOverview,
  getClientDashboardProjects,
} from "@/actions/client-dashboard"
import type { Period } from "@/lib/period"
import { HealthCard } from "@/components/clients/dashboard/health-card"

export type ClientDashboardAccess = {
  demands: boolean
  contracts: boolean
  projects: boolean
  finance: boolean
  integrations: boolean
  logs: boolean
  agenda: boolean
}

export type TabProps = { clientId: string; period: Period | null; access: ClientDashboardAccess }

const COUNT = [{ key: "value", name: "Quantidade", color: "var(--cat-1)" }]
const HOURS = [{ key: "value", name: "Horas", color: "var(--cat-1)" }]
const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]
const HOUR_LABELS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"))

/** One color per category, in a fixed order; rows that already carry one (status, priority) keep it. */
export function colored(rows: { name: string; value: number; color?: string }[]): Record<string, string | number>[] {
  return rows.map((row, i) => ({ name: row.name, value: row.value, color: row.color ?? `var(--cat-${(i % 8) + 1})` }))
}

type Fetcher<T> = (period: Period | null) => Promise<T>
const fetchers = new Map<string, Fetcher<unknown>>()

/** `useInsights` caches by fetcher identity: one stable function per client and tab. */
export function fetcherFor<T>(key: string, create: () => Fetcher<T>): Fetcher<T> {
  let fetcher = fetchers.get(key) as Fetcher<T> | undefined
  if (!fetcher) {
    fetcher = create()
    fetchers.set(key, fetcher as Fetcher<unknown>)
  }
  return fetcher
}

// ── Visão geral ────────────────────────────────────────────────────────────────────────────────

export function OverviewTab({ clientId, access }: TabProps) {
  const { data, loading, failed } = useInsights(
    fetcherFor(`overview:${clientId}`, () => () => getClientDashboardOverview(clientId)),
    null
  )
  if (failed) return <InsightsError />

  const links = [
    { show: true, href: `/registry/clients/${clientId}/history`, label: "Histórico de gerações", icon: History },
    {
      show: access.contracts,
      href: `/operations/contracts?client=${clientId}`,
      label: "Contratos",
      icon: FileSignature,
    },
    { show: access.agenda, href: `/registry/clients/${clientId}/meetings`, label: "Reuniões", icon: CalendarDays },
    {
      show: access.logs,
      href: `/registry/clients/${clientId}/logs`,
      label: "Logs Inscrições e matrículas",
      icon: ScrollText,
    },
  ]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {links
          .filter((l) => l.show)
          .map((l) => (
            <Button key={l.href} variant="outline" size="sm" render={<Link href={l.href} />}>
              <l.icon className="mr-2 h-4 w-4" /> {l.label}
            </Button>
          ))}
      </div>

      <HealthCard load={fetcherFor(`health:${clientId}`, () => () => getClientDashboardHealth(clientId))} />

      {!data ? (
        <StatCardsSkeleton count={4} />
      ) : (
        <>
          <KpiGrid>
            {data.errorsLastWeek !== null && (
              <KpiCard
                title="Erros na Rubeus (7 dias)"
                value={data.errorsLastWeek}
                tone={data.errorsLastWeek ? "bad" : "good"}
                pending={loading}
              />
            )}
            {data.openDemands !== null && (
              <KpiCard
                title="Demandas em aberto"
                value={data.openDemands}
                tone={data.openDemands ? "warn" : "good"}
                pending={loading}
              />
            )}
            {data.contract && (
              <KpiCard
                title="Horas do contrato no mês"
                value={`${hoursLabel(data.contract.used)} / ${hoursLabel(data.contract.contracted)}`}
                hint={`${percent(data.contract.percent)} consumido`}
                tone={data.contract.percent >= 100 ? "bad" : data.contract.percent >= 80 ? "warn" : "good"}
                pending={loading}
              />
            )}
            {data.activeProjects !== null && (
              <KpiCard title="Projetos ativos" value={data.activeProjects} pending={loading} />
            )}
            {data.soap && (
              <KpiCard
                title="Sucesso SOAP (30 dias)"
                value={data.soap.calls ? percent(data.soap.successRate) : "—"}
                hint={`${data.soap.calls} chamadas`}
                tone={!data.soap.calls ? "neutral" : data.soap.successRate >= 95 ? "good" : "warn"}
                pending={loading}
              />
            )}
            {data.backups && (
              <KpiCard
                title="Filtros com backup em erro"
                value={`${data.backups.failing} de ${data.backups.filters}`}
                tone={data.backups.failing ? "bad" : "good"}
                pending={loading}
              />
            )}
          </KpiGrid>
          <ChartGrid>
            {data.errorsDaily && (
              <InsightChart
                title="Erros na Rubeus por dia (30 dias)"
                data={data.errorsDaily}
                nameKey="day"
                series={[{ key: "errors", name: "Erros", color: FAIL_COLOR }]}
                defaultKind="bar-v"
                pending={loading}
                emptyMessage="Nenhum erro guardado no período"
              />
            )}
            {data.demandsMonthly && (
              <InsightChart
                title="Horas e demandas por mês"
                data={data.demandsMonthly}
                nameKey="month"
                series={[
                  { key: "horas", name: "Horas", color: "var(--cat-1)" },
                  { key: "demandas", name: "Demandas", color: "var(--cat-2)" },
                ]}
                defaultKind="line"
                pending={loading}
              />
            )}
          </ChartGrid>
        </>
      )}
    </div>
  )
}

// ── Integrações ────────────────────────────────────────────────────────────────────────────────

export function IntegrationsTab({ clientId, period }: TabProps) {
  const { data, loading, failed } = useInsights(
    fetcherFor(`integrations:${clientId}`, () => (p: Period | null) => getClientDashboardIntegrations(clientId, p)),
    period
  )
  if (failed) return <InsightsError />
  if (!data) return <StatCardsSkeleton count={4} />
  const { soap, backups, rubeus, share } = data

  if (!soap && !backups && !rubeus && !share) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        Você não tem permissão para ver os dados de integração.
      </p>
    )
  }

  return (
    <div className="space-y-4">
      {data.windowLabel && <p className="text-xs text-muted-foreground">{data.windowLabel}</p>}

      {soap && (
        <>
          <SectionTitle>TOTVS (SOAP)</SectionTitle>
          <KpiGrid>
            <KpiCard title="Chamadas" value={soap.kpis.calls} pending={loading} />
            <KpiCard
              title="Falhas"
              value={soap.kpis.failures}
              tone={soap.kpis.failures ? "bad" : "good"}
              pending={loading}
            />
            <KpiCard
              title="Taxa de sucesso"
              value={soap.kpis.calls ? percent(soap.kpis.successRate) : "—"}
              pending={loading}
            />
            <KpiCard
              title="Tempo médio"
              value={ms(soap.kpis.avgMs)}
              hint={`p95 ${ms(soap.kpis.p95Ms)}`}
              pending={loading}
            />
          </KpiGrid>
          <ChartGrid>
            <InsightChart
              title="Sucesso e falha por dia"
              data={soap.daily}
              nameKey="day"
              series={[
                { key: "ok", name: "Sucesso", color: OK_COLOR },
                { key: "fail", name: "Falha", color: FAIL_COLOR },
              ]}
              defaultKind="bar-v"
              stacked
              pending={loading}
            />
            <InsightChart
              title="Latência por dia"
              data={soap.latency}
              nameKey="day"
              series={[
                { key: "avg", name: "Média", color: "var(--cat-1)" },
                { key: "p95", name: "p95", color: "var(--cat-2)" },
              ]}
              valueFormatter={ms}
              defaultKind="line"
              pending={loading}
            />
          </ChartGrid>
          <ChartGrid cols={3}>
            <InsightChart
              title="Tipos de erro"
              data={colored(soap.byErrorKind)}
              nameKey="name"
              series={COUNT}
              colorKey="color"
              defaultKind="donut"
              pending={loading}
            />
            <InsightChart
              title="Chamadas por TBC"
              data={colored(soap.byTbc)}
              nameKey="name"
              series={COUNT}
              colorKey="color"
              defaultKind="bar-h"
              pending={loading}
            />
            <InsightChart
              title="Chamadas por serviço"
              data={colored(soap.byService)}
              nameKey="name"
              series={COUNT}
              colorKey="color"
              defaultKind="bar-h"
              pending={loading}
            />
            <InsightChart
              title="Chamadas por método"
              data={colored(soap.byMethod)}
              nameKey="name"
              series={COUNT}
              colorKey="color"
              defaultKind="bar-h"
              pending={loading}
            />
            {soap.byUser.length > 0 && (
              <InsightChart
                title="Chamadas por usuário"
                data={colored(soap.byUser)}
                nameKey="name"
                series={COUNT}
                colorKey="color"
                defaultKind="bar-h"
                pending={loading}
              />
            )}
          </ChartGrid>
          <HeatmapCard
            title="Horários de uso (SOAP)"
            values={soap.heatmap}
            rowLabels={WEEKDAYS}
            colLabels={HOUR_LABELS}
            unit="chamadas"
            pending={loading}
          />
        </>
      )}

      {backups && (
        <LazySection>
          <div className="space-y-4">
            <SectionTitle>Backups e TBCs</SectionTitle>
            <KpiGrid>
              <KpiCard title="Execuções" value={backups.kpis.runs} pending={loading} />
              <KpiCard
                title="Com erro"
                value={backups.kpis.errors}
                tone={backups.kpis.errors ? "bad" : "good"}
                pending={loading}
              />
              <KpiCard title="Duração média" value={`${backups.kpis.avgMinutes} min`} pending={loading} />
              <KpiCard
                title="Filtros atrasados"
                value={backups.kpis.overdueFilters}
                tone={backups.kpis.overdueFilters ? "warn" : "good"}
                pending={loading}
              />
            </KpiGrid>
            <InsightChart
              title="Backups por dia"
              data={backups.daily}
              nameKey="day"
              series={[
                { key: "done", name: "Concluído", color: OK_COLOR },
                { key: "error", name: "Erro", color: FAIL_COLOR },
                { key: "running", name: "Em execução", color: WARN_COLOR },
              ]}
              defaultKind="bar-v"
              stacked
              pending={loading}
            />
            <ChartGrid cols={3}>
              <InsightChart
                title="Disparo"
                data={colored(backups.byTrigger.filter((r) => r.value))}
                nameKey="name"
                series={COUNT}
                colorKey="color"
                defaultKind="donut"
                pending={loading}
              />
              <InsightChart
                title="Último resultado por filtro"
                data={colored(backups.filtersLastBackup)}
                nameKey="name"
                series={COUNT}
                colorKey="color"
                defaultKind="donut"
                pending={loading}
              />
              <InsightChart
                title="Agendamento dos filtros"
                data={colored(backups.filtersBySchedule)}
                nameKey="name"
                series={COUNT}
                colorKey="color"
                defaultKind="bar-h"
                pending={loading}
              />
              <InsightChart
                title="Licença dos TBCs"
                data={colored(backups.tbcLicense)}
                nameKey="name"
                series={COUNT}
                colorKey="color"
                defaultKind="donut"
                pending={loading}
              />
            </ChartGrid>
          </div>
        </LazySection>
      )}

      {(rubeus || share) && (
        <LazySection>
          <div className="space-y-4">
            <SectionTitle>Rubeus e links compartilhados</SectionTitle>
            <ChartGrid>
              {rubeus && (
                <InsightChart
                  title="Documentos e análises por ferramenta"
                  data={colored(rubeus.generationsByTool)}
                  nameKey="name"
                  series={COUNT}
                  colorKey="color"
                  defaultKind="bar-h"
                  pending={loading}
                />
              )}
              {rubeus && (
                <InsightChart
                  title="Gerações por dia"
                  data={rubeus.generationsDaily}
                  nameKey="day"
                  series={[{ key: "total", name: "Gerações", color: "var(--cat-3)" }]}
                  defaultKind="line"
                  pending={loading}
                />
              )}
              {share && (
                <InsightChart
                  title="Acessos aos links por dia"
                  data={share.daily}
                  nameKey="day"
                  series={[{ key: "acessos", name: "Acessos", color: "var(--cat-7)" }]}
                  defaultKind="bar-v"
                  pending={loading}
                />
              )}
              {share && (
                <InsightChart
                  title="Resultado dos acessos"
                  data={colored(share.outcomes)}
                  nameKey="name"
                  series={COUNT}
                  colorKey="color"
                  defaultKind="donut"
                  pending={loading}
                />
              )}
            </ChartGrid>
          </div>
        </LazySection>
      )}
    </div>
  )
}

// ── Demandas ───────────────────────────────────────────────────────────────────────────────────

export function DemandsTab({ clientId, period }: TabProps) {
  const { data, loading, failed } = useInsights(
    fetcherFor(`demands:${clientId}`, () => (p: Period | null) => getClientDashboardDemands(clientId, p)),
    period
  )
  if (failed) return <InsightsError />
  if (!data) return <StatCardsSkeleton count={4} />

  return (
    <div className="space-y-4">
      <KpiGrid>
        <KpiCard title="Demandas" value={data.kpis.count} pending={loading} />
        <KpiCard title="Horas" value={hoursLabel(data.kpis.hours)} pending={loading} />
        <KpiCard title="Em aberto" value={data.kpis.open} tone={data.kpis.open ? "warn" : "good"} pending={loading} />
        <KpiCard title="Média por demanda" value={hoursLabel(data.kpis.avgHours)} pending={loading} />
      </KpiGrid>
      <ChartGrid>
        <InsightChart
          title="Horas por mês: avulsas e projetos"
          data={data.monthly}
          nameKey="month"
          series={[
            { key: "avulsas", name: "Avulsas", color: "var(--cat-1)" },
            { key: "projetos", name: "Projetos", color: "var(--cat-2)" },
          ]}
          defaultKind="bar-v"
          stacked
          pending={loading}
        />
        <InsightChart
          title="Demandas por mês"
          data={data.monthly}
          nameKey="month"
          series={[{ key: "demandas", name: "Demandas", color: "var(--cat-3)" }]}
          defaultKind="line"
          pending={loading}
        />
      </ChartGrid>
      <ChartGrid cols={3}>
        <InsightChart
          title="Status"
          data={colored(data.status)}
          nameKey="name"
          series={COUNT}
          colorKey="color"
          defaultKind="donut"
          pending={loading}
        />
        <InsightChart
          title="Prioridade"
          data={colored(data.priority)}
          nameKey="name"
          series={COUNT}
          colorKey="color"
          defaultKind="donut"
          pending={loading}
        />
        <InsightChart
          title="Dia da semana"
          data={data.weekdays.map((r) => ({ name: r.name, value: r.value }))}
          nameKey="name"
          series={COUNT}
          defaultKind="bar-v"
          pending={loading}
        />
        <InsightChart
          title="Horas por tipo"
          data={colored(data.types)}
          nameKey="name"
          series={HOURS}
          colorKey="color"
          defaultKind="bar-h"
          pending={loading}
        />
        <InsightChart
          title="Horas por setor"
          data={colored(data.departments)}
          nameKey="name"
          series={HOURS}
          colorKey="color"
          defaultKind="bar-h"
          pending={loading}
        />
        <InsightChart
          title="Demandas por solicitante"
          data={colored(data.requesters)}
          nameKey="name"
          series={COUNT}
          colorKey="color"
          defaultKind="bar-h"
          pending={loading}
        />
        <InsightChart
          title="Horas por tag"
          data={colored(data.tags)}
          nameKey="name"
          series={HOURS}
          colorKey="color"
          defaultKind="bar-h"
          pending={loading}
        />
        {data.analysts && (
          <InsightChart
            title="Horas por analista"
            data={colored(data.analysts)}
            nameKey="name"
            series={HOURS}
            colorKey="color"
            defaultKind="bar-h"
            pending={loading}
          />
        )}
      </ChartGrid>
    </div>
  )
}

// ── Contratos ──────────────────────────────────────────────────────────────────────────────────

export function ContractsTab({ clientId, period }: TabProps) {
  const { data, loading, failed } = useInsights(
    fetcherFor(`contracts:${clientId}`, () => (p: Period | null) => getClientDashboardContracts(clientId, p)),
    period
  )
  if (failed) return <InsightsError />
  if (!data) return <StatCardsSkeleton count={4} />

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">Os gráficos mensais mostram o ano {period?.year ?? "atual"}.</p>
      <KpiGrid>
        <KpiCard title="Contratos ativos" value={data.kpis.activeContracts} pending={loading} />
        <KpiCard title="Horas por mês" value={hoursLabel(data.kpis.monthlyHours)} pending={loading} />
        <KpiCard
          title="Valor mensal"
          value={data.kpis.monthlyValue ? brl(data.kpis.monthlyValue) : "—"}
          pending={loading}
        />
        <KpiCard title="Horas usadas no ano" value={hoursLabel(data.kpis.usedInYear)} pending={loading} />
      </KpiGrid>
      <ChartGrid>
        <InsightChart
          title="Contratado x usado"
          data={data.usage}
          nameKey="month"
          series={[
            { key: "contrato", name: "Contratado", color: "var(--cat-1)" },
            { key: "horas", name: "Usado", color: "var(--cat-2)" },
          ]}
          valueFormatter={hoursLabel}
          defaultKind="bar-v"
          pending={loading}
        />
        <InsightChart
          title="Percentual consumido"
          data={data.usage}
          nameKey="month"
          series={[{ key: "percentual", name: "Consumo", color: "var(--cat-7)" }]}
          valueFormatter={percent}
          decimal
          defaultKind="line"
          pending={loading}
        />
      </ChartGrid>
      <ChartGrid cols={3}>
        <InsightChart
          title="Horas extras por mês"
          data={data.extraHours}
          nameKey="month"
          series={[{ key: "horas", name: "Horas extras", color: "var(--cat-4)" }]}
          defaultKind="bar-v"
          pending={loading}
        />
        <InsightChart
          title="Maior alerta de consumo"
          data={data.alerts}
          nameKey="month"
          series={[{ key: "maior", name: "Limite atingido", color: WARN_COLOR }]}
          valueFormatter={percent}
          defaultKind="bar-v"
          pending={loading}
        />
        <InsightChart
          title="Situação dos contratos"
          data={colored(data.status)}
          nameKey="name"
          series={COUNT}
          colorKey="color"
          defaultKind="donut"
          pending={loading}
        />
      </ChartGrid>
    </div>
  )
}

// ── Projetos ───────────────────────────────────────────────────────────────────────────────────

export function ProjectsTab({ clientId }: TabProps) {
  const { data, loading, failed } = useInsights(
    fetcherFor(`projects:${clientId}`, () => () => getClientDashboardProjects(clientId)),
    null
  )
  if (failed) return <InsightsError />
  if (!data) return <StatCardsSkeleton count={4} />

  return (
    <div className="space-y-4">
      <KpiGrid>
        <KpiCard title="Projetos" value={data.kpis.projects} pending={loading} />
        <KpiCard title="Progresso médio" value={percent(data.kpis.avgProgress)} pending={loading} />
        <KpiCard
          title="Tarefas atrasadas"
          value={data.kpis.overdueTasks}
          tone={data.kpis.overdueTasks ? "bad" : "good"}
          pending={loading}
        />
        <KpiCard
          title="Riscos abertos"
          value={data.kpis.openRisks}
          tone={data.kpis.openRisks ? "warn" : "good"}
          pending={loading}
        />
      </KpiGrid>
      <ChartGrid cols={3}>
        <InsightChart
          title="Status dos projetos"
          data={colored(data.status)}
          nameKey="name"
          series={COUNT}
          colorKey="color"
          defaultKind="donut"
          pending={loading}
        />
        <InsightChart
          title="Saúde"
          data={colored(data.health)}
          nameKey="name"
          series={COUNT}
          colorKey="color"
          defaultKind="donut"
          pending={loading}
        />
        <InsightChart
          title="Prioridade"
          data={colored(data.priority)}
          nameKey="name"
          series={COUNT}
          colorKey="color"
          defaultKind="donut"
          pending={loading}
        />
      </ChartGrid>
      <ChartGrid>
        <InsightChart
          title="Progresso por projeto"
          data={data.progress}
          nameKey="name"
          series={[{ key: "value", name: "Progresso", color: "var(--cat-3)" }]}
          valueFormatter={percent}
          defaultKind="bar-h"
          pending={loading}
        />
        <InsightChart
          title="Horas: orçado, estimado e realizado"
          data={data.budget}
          nameKey="name"
          series={[
            { key: "orcado", name: "Orçado", color: "var(--cat-1)" },
            { key: "estimado", name: "Estimado", color: "var(--cat-2)" },
            { key: "realizado", name: "Realizado", color: "var(--cat-3)" },
          ]}
          valueFormatter={hoursLabel}
          defaultKind="bar-h"
          pending={loading}
        />
        <InsightChart
          title="Status das tarefas"
          data={colored(data.taskStatus)}
          nameKey="name"
          series={COUNT}
          colorKey="color"
          defaultKind="bar-h"
          pending={loading}
        />
        <InsightChart
          title="Tarefas concluídas por mês"
          data={data.completedMonthly}
          nameKey="month"
          series={[{ key: "concluidas", name: "Concluídas", color: OK_COLOR }]}
          defaultKind="bar-v"
          pending={loading}
        />
        <InsightChart
          title="Horas apontadas por mês"
          data={data.hoursMonthly}
          nameKey="month"
          series={[{ key: "horas", name: "Horas", color: "var(--cat-7)" }]}
          valueFormatter={hoursLabel}
          defaultKind="line"
          pending={loading}
        />
        <InsightChart
          title="Status dos riscos"
          data={colored(data.riskStatus)}
          nameKey="name"
          series={COUNT}
          colorKey="color"
          defaultKind="donut"
          pending={loading}
        />
      </ChartGrid>
      <HeatmapCard
        title="Matriz de riscos abertos (impacto x probabilidade)"
        values={data.riskMatrix}
        rowLabels={["I5", "I4", "I3", "I2", "I1"]}
        colLabels={["P1", "P2", "P3", "P4", "P5"]}
        unit="riscos"
        color={FAIL_COLOR}
        pending={loading}
        emptyMessage="Nenhum risco aberto"
      />
    </div>
  )
}

// ── Financeiro ─────────────────────────────────────────────────────────────────────────────────

export function FinanceTab({ clientId, period }: TabProps) {
  const { data, loading, failed } = useInsights(
    fetcherFor(`finance:${clientId}`, () => (p: Period | null) => getClientDashboardFinance(clientId, p)),
    period
  )
  if (failed) return <InsightsError />
  if (!data) return <StatCardsSkeleton count={4} />

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        Somente o que está lançado para este cliente: despesas gerais da empresa não entram.
      </p>
      <KpiGrid>
        <KpiCard title="Receita" value={brl(data.kpis.revenue)} pending={loading} />
        <KpiCard title="Custo com analistas" value={brl(data.kpis.cost)} pending={loading} />
        <KpiCard title="Despesas" value={brl(data.kpis.expenses)} pending={loading} />
        <KpiCard
          title="Margem"
          value={data.kpis.hasRevenue ? brl(data.kpis.margin) : "—"}
          hint={data.kpis.hasRevenue ? `ROI ${percent(data.kpis.roi)}` : "Nenhum contrato com valor mensal"}
          tone={!data.kpis.hasRevenue ? "neutral" : data.kpis.margin >= 0 ? "good" : "bad"}
          pending={loading}
        />
      </KpiGrid>
      <ChartGrid>
        <InsightChart
          title="Receita, custo e despesas por mês"
          data={data.monthly}
          nameKey="label"
          series={[
            { key: "revenue", name: "Receita", color: "var(--cat-1)" },
            { key: "cost", name: "Custo", color: "var(--cat-2)" },
            { key: "expenses", name: "Despesas", color: "var(--cat-4)" },
          ]}
          valueFormatter={brl}
          decimal
          defaultKind="bar-v"
          pending={loading}
        />
        <InsightChart
          title="Margem por mês"
          data={data.monthly}
          nameKey="label"
          series={[{ key: "margin", name: "Margem" }]}
          valueFormatter={brl}
          decimal
          signed
          defaultKind="bar-v"
          allowedKinds={["bar-v", "line"]}
          pending={loading}
        />
        <InsightChart
          title="Custo por analista"
          data={colored(data.analysts.map((a) => ({ name: a.name, value: a.gross, color: a.color })))}
          nameKey="name"
          series={[{ key: "value", name: "Custo", color: "var(--cat-2)" }]}
          colorKey="color"
          valueFormatter={brl}
          decimal
          defaultKind="bar-h"
          pending={loading}
        />
        <InsightChart
          title="Despesas por categoria"
          data={colored(data.expensesByCategory)}
          nameKey="name"
          series={[{ key: "value", name: "Despesas", color: "var(--cat-4)" }]}
          colorKey="color"
          valueFormatter={brl}
          decimal
          defaultKind="donut"
          pending={loading}
        />
      </ChartGrid>
    </div>
  )
}
