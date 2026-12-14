"use client"

import { ClientBadge, branchTooltip } from "@/components/dashboard/client-tooltip"
import { getBackgroundInsights, getBackupInsights, getOtherIntegrationsInsights, getRubeusInsights, getTotvsSoapInsights } from "@/actions/dashboard-insights"
import type { Period } from "@/lib/period"
import type { ChartSeries } from "@/components/shared/charts/chart-types"
import { HeatmapCard } from "@/components/shared/charts/heatmap-card"
import { formatDate, formatNumber, formatPercent } from "@/utils/format"
import { InsightChart, ChartGrid, KpiCard, KpiGrid, LazySection, SectionTitle, InsightsError } from "./insight-parts"
import { InsightTable } from "./insight-table"
import { useInsights } from "./use-insights"
import { FAIL_COLOR, OK_COLOR, WARN_COLOR, ms } from "./format"

const OK_FAIL: ChartSeries[] = [
  { key: "ok", name: "Sucesso", color: OK_COLOR, fixedColor: true },
  { key: "fail", name: "Falha", color: FAIL_COLOR, fixedColor: true },
]
const VALUE: ChartSeries[] = [{ key: "value", name: "Chamadas", color: "var(--chart-2)" }]
const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]
const HOURS = Array.from({ length: 24 }, (_, i) => `${i}h`)

/** Props: which sections the user may see (the server also enforces it on every action). */
export interface IntegrationsInsightsProps {
  period: Period | null
  canSoap: boolean
  canBackups: boolean
  /** Organization-wide integration data (API, jobs, e-mail): `integrations:execute`. */
  canIntegrationsApi: boolean
}

/** TOTVS (SOAP, backups, jobs, e-mail), Rubeus and the other integrations. Each section loads on its own, as it nears the viewport. */
export function IntegrationsInsights({ period, canSoap, canBackups, canIntegrationsApi }: IntegrationsInsightsProps) {
  return (
    <div className="space-y-4">
      {canSoap && (
        <LazySection>
          <TotvsSection period={period} />
        </LazySection>
      )}
      {canBackups && (
        <LazySection>
          <BackupsSection period={period} />
        </LazySection>
      )}
      {canIntegrationsApi && (
        <>
          <LazySection>
            <BackgroundSection period={period} />
          </LazySection>
          <LazySection>
            <RubeusSection period={period} />
          </LazySection>
          <LazySection>
            <OthersSection period={period} />
          </LazySection>
        </>
      )}
    </div>
  )
}

function TotvsSection({ period }: { period: Period | null }) {
  const { data: totvs, loading, failed } = useInsights(getTotvsSoapInsights, period)
  if (failed) return <InsightsError />
  const windowNote = totvs?.windowLabel ?? (period ? "Período selecionado" : "")
  return (
    <div className="space-y-4">
      <SectionTitle hint={`${windowNote}. Chamadas SOAP aos TBCs dos clientes que você acessa.`}>TOTVS RM — chamadas SOAP</SectionTitle>
      <KpiGrid>
        <KpiCard pending={loading} title="Chamadas" value={totvs ? formatNumber(totvs.kpis.calls) : "—"} hint={totvs && totvs.kpis.unidentified > 0 ? `${formatNumber(totvs.kpis.unidentified)} sem cliente identificado (fora da conta)` : "No período"} />
        <KpiCard pending={loading} title="Taxa de sucesso" value={totvs && totvs.kpis.calls > 0 ? formatPercent(totvs.kpis.successRate) : "—"} tone={totvs && totvs.kpis.successRate < 95 ? "bad" : "good"} hint={totvs ? `${formatNumber(totvs.kpis.failures)} falhas` : undefined} />
        <KpiCard pending={loading} title="Latência média" value={totvs ? ms(totvs.kpis.avgMs) : "—"} hint={totvs ? `Mediana ${ms(totvs.kpis.medianMs)} · P95 ${ms(totvs.kpis.p95Ms)}` : undefined} />
        <KpiCard pending={loading} title="Maior latência" value={totvs ? ms(totvs.kpis.maxMs) : "—"} hint="Detalhes em Chamadas mais lentas" />
      </KpiGrid>
      <ChartGrid>
        <InsightChart pending={loading} title="Sucesso x falha por dia" data={totvs?.daily ?? []} nameKey="day" series={OK_FAIL} defaultKind="bar-v" allowedKinds={["bar-v", "line"]} stacked area emptyMessage="Nenhuma chamada no período" height={300} valueFormatter={formatNumber} />
        <InsightChart
          pending={loading}
          title="Latência por dia (média e P95)"
          data={totvs?.latency ?? []}
          nameKey="day"
          series={[
            { key: "avg", name: "Média", color: "var(--chart-2)", fixedColor: true },
            { key: "p95", name: "P95", color: WARN_COLOR, fixedColor: true },
          ]}
          defaultKind="line"
          allowedKinds={["line", "bar-v"]}
          emptyMessage="Sem medições de tempo"
          height={300}
          decimal
          valueFormatter={ms}
        />
        <InsightChart pending={loading} title="Chamadas por cliente" data={totvs?.byClient ?? []} tooltipDetails={branchTooltip(totvs?.byClient ?? [])} nameKey="name" series={VALUE} defaultKind="bar-h" colorKey="color" emptyMessage="Nenhuma chamada por cliente (logs antigos sem TBC identificado ficam de fora)" height={320} valueFormatter={formatNumber} />
        <InsightChart pending={loading} title="Falhas por cliente" tooltipDetails={branchTooltip(totvs?.byClient ?? [])} data={(totvs?.byClient ?? []).map((c) => ({ name: c.name, color: c.color, value: c.fail }))} nameKey="name" series={[{ key: "value", name: "Falhas", color: FAIL_COLOR }]} defaultKind="bar-h" colorKey="color" emptyMessage="Nenhuma falha no período" height={320} valueFormatter={formatNumber} />
        <InsightChart pending={loading} title="Chamadas por TBC" data={totvs?.byTbc ?? []} nameKey="name" series={VALUE} defaultKind="bar-h" emptyMessage="Nenhuma chamada no período" height={320} valueFormatter={formatNumber} />
        <InsightChart pending={loading} title="Chamadas por serviço (Web Service)" data={totvs?.byService ?? []} nameKey="name" series={VALUE} defaultKind="donut" colorByIndex emptyMessage="Nenhuma chamada no período" height={320} valueFormatter={formatNumber} />
        <InsightChart pending={loading} title="Chamadas por método SOAP" data={totvs?.byMethod ?? []} nameKey="name" series={VALUE} defaultKind="bar-h" emptyMessage="Nenhuma chamada no período" height={320} valueFormatter={formatNumber} />
        <InsightChart pending={loading} title="Principais tipos de erro" data={totvs?.byErrorKind ?? []} nameKey="name" series={[{ key: "value", name: "Falhas", color: FAIL_COLOR }]} defaultKind="donut" colorByIndex emptyMessage="Nenhuma falha no período" height={320} valueFormatter={formatNumber} />
        <InsightChart pending={loading} title="Chamadas por usuário" data={totvs?.byUser ?? []} nameKey="name" series={VALUE} defaultKind="bar-h" emptyMessage="Nenhuma chamada no período" height={320} valueFormatter={formatNumber} />
        <InsightTable
          pending={loading}
          title="Chamadas mais lentas"
          rows={totvs?.slowest ?? []}
          emptyMessage="Sem medições de tempo"
          columns={[
            { key: "durationMs", label: "Duração", render: (r) => <span className="whitespace-nowrap font-medium">{ms(r.durationMs)}</span>, sortValue: (r) => r.durationMs },
            { key: "createdAt", label: "Quando", render: (r) => <span className="whitespace-nowrap">{formatDate(r.createdAt)}</span>, sortValue: (r) => r.createdAt },
            { key: "client", label: "Cliente", render: (r) => <ClientBadge clientId={r.clientId} name={r.client} color={r.color} metrics={[["Duração", ms(r.durationMs)], ["Quando", formatDate(r.createdAt)], ["Método", r.method]]} /> },
            { key: "method", label: "Método", render: (r) => <span title={r.service}>{r.method}</span> },
            { key: "error", label: "Resultado", render: (r) => <span className="inline-block max-w-[16rem] truncate align-bottom" title={r.error ?? undefined}>{r.error ?? "Sucesso"}</span>, sortValue: (r) => r.error ?? "" },
          ]}
        />
        <HeatmapCard pending={loading} title="Horário de pico (dia da semana × hora)" values={totvs?.heatmap ?? []} rowLabels={WEEKDAYS} colLabels={HOURS} unit="chamadas" />
      </ChartGrid>

    </div>
  )
}

function BackupsSection({ period }: { period: Period | null }) {
  const { data: backups, loading, failed } = useInsights(getBackupInsights, period)
  if (failed) return <InsightsError />
  return (
    <div className="space-y-4">
      <SectionTitle hint="Execuções dos filtros para backup de sentenças">Backups de sentenças</SectionTitle>
      <KpiGrid>
        <KpiCard pending={loading} title="Execuções" value={backups ? formatNumber(backups.kpis.runs) : "—"} />
        <KpiCard pending={loading} title="Com erro" value={backups ? formatNumber(backups.kpis.errors) : "—"} tone={backups && backups.kpis.errors > 0 ? "bad" : "good"} />
        <KpiCard pending={loading} title="Duração média" value={backups ? `${formatNumber(backups.kpis.avgMinutes)} min` : "—"} />
        <KpiCard pending={loading} title="Filtros atrasados" value={backups ? formatNumber(backups.kpis.overdueFilters) : "—"} tone={backups && backups.kpis.overdueFilters > 0 ? "warn" : "good"} hint="Agendados e sem rodar no horário" />
      </KpiGrid>
      <ChartGrid>
        <InsightChart
          pending={loading}
          title="Backups por dia e status"
          data={backups?.daily ?? []}
          nameKey="day"
          series={[
            { key: "done", name: "Concluído", color: OK_COLOR, fixedColor: true },
            { key: "error", name: "Erro", color: FAIL_COLOR, fixedColor: true },
            { key: "running", name: "Em execução", color: WARN_COLOR, fixedColor: true },
          ]}
          defaultKind="bar-v"
          allowedKinds={["bar-v", "line"]}
          stacked
          area
          emptyMessage="Nenhum backup no período"
          height={300}
          valueFormatter={formatNumber}
        />
        <InsightChart pending={loading} title="Backups com erro por cliente" data={backups?.errorsByClient ?? []} tooltipDetails={branchTooltip(backups?.errorsByClient ?? [])} nameKey="name" series={[{ key: "value", name: "Erros", color: FAIL_COLOR }]} defaultKind="bar-h" colorKey="color" emptyMessage="Nenhum backup com erro" height={300} valueFormatter={formatNumber} />
        <InsightChart pending={loading} title="Backups: manuais x agendados" data={backups?.byTrigger ?? []} nameKey="name" series={VALUE} defaultKind="donut" colorByIndex emptyMessage="Nenhum backup no período" height={300} valueFormatter={formatNumber} />
        <InsightTable
          pending={loading}
          title="Filtros com backup atrasado"
          rows={backups?.overdue ?? []}
          emptyMessage="Nenhum filtro atrasado"
          columns={[
            { key: "client", label: "Cliente", render: (r) => <ClientBadge clientId={r.clientId} name={r.client} color={r.color} metrics={[["Filtro", r.filter], ["Último backup", r.lastBackupAt ? formatDate(r.lastBackupAt) : "Nunca"]]} /> },
            { key: "filter", label: "Filtro", render: (r) => <span className="inline-block max-w-[16rem] truncate align-bottom" title={r.filter}>{r.filter}</span> },
            { key: "lastBackupAt", label: "Último backup", render: (r) => (r.lastBackupAt ? formatDate(r.lastBackupAt) : "Nunca"), sortValue: (r) => r.lastBackupAt ?? "" },
          ]}
        />
      </ChartGrid>

    </div>
  )
}

function BackgroundSection({ period }: { period: Period | null }) {
  const { data: bg, loading, failed } = useInsights(getBackgroundInsights, period)
  if (failed) return <InsightsError />
  return (
    <div className="space-y-4">
      <SectionTitle hint="Tarefas internas, e-mails e automação de fichas">Processos em segundo plano, e-mails e fichas</SectionTitle>
      <ChartGrid>
        <InsightChart
          pending={loading}
          title="Tarefas em segundo plano por tipo e status"
          data={bg?.jobs.byType ?? []}
          nameKey="type"
          series={[
            { key: "done", name: "Concluída", color: OK_COLOR, fixedColor: true },
            { key: "failed", name: "Falhou", color: FAIL_COLOR, fixedColor: true },
            { key: "running", name: "Em execução", color: WARN_COLOR, fixedColor: true },
            { key: "queued", name: "Na fila", color: "var(--chart-3)", fixedColor: true },
          ]}
          defaultKind="bar-h"
          allowedKinds={["bar-h", "bar-v"]}
          stacked
          emptyMessage="Nenhuma tarefa no período"
          height={300}
          valueFormatter={formatNumber}
        />
        <InsightChart
          pending={loading}
          title="E-mails por dia e status"
          data={bg?.emails.daily ?? []}
          nameKey="day"
          series={[
            { key: "sent", name: "Enviado", color: OK_COLOR, fixedColor: true },
            { key: "failed", name: "Falhou", color: FAIL_COLOR, fixedColor: true },
            { key: "skipped", name: "Ignorado", color: "var(--chart-3)", fixedColor: true },
          ]}
          defaultKind="bar-v"
          allowedKinds={["bar-v", "line"]}
          stacked
          area
          emptyMessage="Nenhum e-mail no período"
          height={300}
          valueFormatter={formatNumber}
        />
        <InsightChart pending={loading} title="Automação de fichas por resultado" data={bg?.fichaRuns ?? []} nameKey="name" series={VALUE} defaultKind="donut" colorByIndex emptyMessage="Nenhuma execução no período" height={300} valueFormatter={formatNumber} />
        <KpiCard pending={loading} title="Tarefas: espera média na fila" value={bg ? `${formatNumber(bg.jobs.avgWaitSeconds)}s` : "—"} hint={bg ? `${formatNumber(bg.jobs.retried)} com nova tentativa` : undefined} />
      </ChartGrid>

    </div>
  )
}

function RubeusSection({ period }: { period: Period | null }) {
  const { data: rubeus, loading, failed } = useInsights(getRubeusInsights, period)
  if (failed) return <InsightsError />
  return (
    <div className="space-y-4">
      <SectionTitle hint="Chamadas de API (login/acesso, PS e demais) e gerações das ferramentas Rubeus">Rubeus</SectionTitle>
      <KpiGrid>
        <KpiCard pending={loading} title="Chamadas à API" value={rubeus ? formatNumber(rubeus.kpis.calls) : "—"} hint="Org inteira (API sem cliente)" />
        <KpiCard pending={loading} title="Taxa de sucesso" value={rubeus && rubeus.kpis.calls > 0 ? formatPercent(rubeus.kpis.successRate) : "—"} tone={rubeus && rubeus.kpis.successRate < 95 ? "bad" : "good"} hint={rubeus ? `${formatNumber(rubeus.kpis.failures)} falhas` : undefined} />
        <KpiCard pending={loading} title="Latência média" value={rubeus ? ms(rubeus.kpis.avgMs) : "—"} />
        <KpiCard pending={loading} title="Gerações salvas" value={rubeus ? formatNumber(rubeus.kpis.generations) : "—"} hint={rubeus ? `${formatNumber(rubeus.kpis.logsSynced)} logs sincronizados` : undefined} />
      </KpiGrid>
      <ChartGrid>
        <InsightChart pending={loading} title="Rubeus: sucesso x falha por dia" data={rubeus?.daily ?? []} nameKey="day" series={OK_FAIL} defaultKind="bar-v" allowedKinds={["bar-v", "line"]} stacked area emptyMessage="Nenhuma chamada ao Rubeus no período" height={300} valueFormatter={formatNumber} />
        <InsightChart pending={loading} title="Rubeus: latência média por dia" data={rubeus?.latency ?? []} nameKey="day" series={[{ key: "avg", name: "Média", color: "var(--chart-2)" }]} defaultKind="line" allowedKinds={["line", "bar-v"]} emptyMessage="Sem medições de tempo" height={300} decimal valueFormatter={ms} />
        <InsightChart pending={loading} title="Gerações por ferramenta" data={rubeus?.generationsByTool ?? []} nameKey="name" series={VALUE} defaultKind="donut" colorByIndex emptyMessage="Nenhuma geração no período" height={300} valueFormatter={formatNumber} />
        <InsightChart pending={loading} title="Gerações por cliente" data={rubeus?.generationsByClient ?? []} tooltipDetails={branchTooltip(rubeus?.generationsByClient ?? [])} nameKey="name" series={VALUE} defaultKind="bar-h" colorKey="color" emptyMessage="Nenhuma geração no período" height={300} valueFormatter={formatNumber} />
        <InsightChart pending={loading} title="Gerações por dia" data={rubeus?.generationsDaily ?? []} nameKey="day" series={[{ key: "total", name: "Gerações", color: "var(--chart-2)" }]} defaultKind="bar-v" allowedKinds={["bar-v", "line"]} emptyMessage="Nenhuma geração no período" height={300} valueFormatter={formatNumber} />
        <InsightChart pending={loading} title="Logs do Rubeus por categoria" data={rubeus?.logsByCategory ?? []} nameKey="name" series={VALUE} defaultKind="bar-h" emptyMessage="Nenhum log sincronizado no período" height={300} valueFormatter={formatNumber} />
        <InsightChart pending={loading} title="Duração média por categoria (logs)" data={rubeus?.logsByCategory ?? []} nameKey="name" series={[{ key: "avgMs", name: "Duração média", color: WARN_COLOR }]} defaultKind="bar-h" emptyMessage="Nenhum log sincronizado no período" height={300} decimal valueFormatter={ms} />
        <InsightChart pending={loading} title="Logs do Rubeus por cliente" data={rubeus?.logsByClient ?? []} tooltipDetails={branchTooltip(rubeus?.logsByClient ?? [])} nameKey="name" series={VALUE} defaultKind="bar-h" colorKey="color" emptyMessage="Nenhum log sincronizado no período" height={300} valueFormatter={formatNumber} />
        <InsightChart pending={loading} title="Logs do Rubeus por portal" data={rubeus?.logsByPortal ?? []} nameKey="name" series={VALUE} defaultKind="bar-h" emptyMessage="Nenhum log sincronizado no período" height={300} valueFormatter={formatNumber} />
        <InsightChart pending={loading} title="API: sucesso x falha por integração Rubeus" data={rubeus?.byIntegration ?? []} nameKey="name" series={OK_FAIL} defaultKind="bar-v" stacked emptyMessage="Nenhuma chamada no período" height={300} valueFormatter={formatNumber} />
      </ChartGrid>

    </div>
  )
}

function OthersSection({ period }: { period: Period | null }) {
  const { data: others, loading, failed } = useInsights(getOtherIntegrationsInsights, period)
  if (failed) return <InsightsError />
  return (
    <div className="space-y-4">
      <SectionTitle hint="TPI, Cielo, IA, e-mail e Google Sheets">Outras integrações</SectionTitle>
      <ChartGrid>
        <InsightChart pending={loading} title="Sucesso x falha por integração" data={others?.byIntegration ?? []} nameKey="name" series={OK_FAIL} defaultKind="bar-h" allowedKinds={["bar-h", "bar-v"]} stacked emptyMessage="Nenhuma chamada no período" height={300} valueFormatter={formatNumber} />
        <InsightChart pending={loading} title="Latência média por integração" data={others?.byIntegration ?? []} nameKey="name" series={[{ key: "avgMs", name: "Média", color: "var(--chart-2)" }]} defaultKind="bar-h" allowedKinds={["bar-h", "bar-v"]} emptyMessage="Nenhuma chamada no período" height={300} decimal valueFormatter={ms} />
      </ChartGrid>
    </div>
  )
}
