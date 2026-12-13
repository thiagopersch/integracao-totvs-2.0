/** Integrações tab (web dashboard-client.tsx + integrations-insights.tsx). */
import { keepPreviousData } from "@tanstack/react-query"
import { useState } from "react"
import { Text, View } from "react-native"

import { useRpc } from "@/api/rpc"
import {
  FAIL_COLOR,
  Heatmap,
  InsightChart,
  InsightTable,
  KpiCard,
  KpiGrid,
  OK_COLOR,
  WARN_COLOR,
  colored,
  ms,
  percent,
  type ChartRow,
  type Series,
} from "@/components/charts"
import { PickerField } from "@/components/picker"
import { Badge, Card, Muted, Row } from "@/components/ui"
import { formatDateTime, formatNumber } from "@/lib/format"
import { TabBody, periodArg } from "@/modules/clients/tabs"
import { font, spacing, useTheme } from "@/theme/theme"

import { Heading, useSection, type Named, type SoapLog, type TabProps } from "./shared"

const count = (value: number) => formatNumber(value, 0)
const OK_FAIL: Series[] = [
  { key: "ok", name: "Sucesso", color: OK_COLOR },
  { key: "fail", name: "Falha", color: FAIL_COLOR },
]
const VALUE: Series[] = [{ key: "value", name: "Chamadas", color: "cat-2" }]
const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]
const HOURS = Array.from({ length: 24 }, (_, i) => `${i}h`)

const soapPath = (dataserver: string | null, process: string | null) =>
  [(dataserver ?? "").replace(/\/+$/, ""), process ?? ""].filter(Boolean).join("/")

export function IntegrationsTab({ period, data, pending }: TabProps) {
  const { colors } = useTheme()
  const [clientId, setClientId] = useState("all")
  const options = useRpc<{ clients: { id: string; name: string; color: string }[] }>("dashboard.usageOptions", [], {
    staleTime: 5 * 60_000,
  })
  const byClient = useRpc<{ chartData: ChartRow[]; recentLogs: SoapLog[] }>(
    "dashboard.clientIntegrations",
    [clientId, periodArg(period)],
    { enabled: clientId !== "all", placeholderData: keepPreviousData }
  )
  const shown = clientId === "all" ? data : byClient.data
  const loading = clientId === "all" ? pending : byClient.isFetching

  return (
    <>
      <PickerField
        label="Cliente"
        options={[{ id: "all", name: "Todos os clientes" }, ...(options.data?.clients ?? [])]}
        value={[clientId]}
        onChange={(v) => setClientId(v[0] ?? "all")}
      />
      <InsightChart
        pending={loading}
        title={`Integrações - ${period ? "Período Selecionado" : "Últimos 7 Dias"}`}
        data={shown?.chartData}
        nameKey="date"
        series={[{ key: "calls", name: "Chamadas", color: "cat-1" }]}
        kind="line"
        allowedKinds={["line", "bar-v", "bar-h"]}
        emptyMessage="Nenhum dado disponível"
      />
      <Card>
        <Text style={[font.body, { color: colors.text, fontWeight: "600" }]}>Últimas Execuções SOAP</Text>
        {!shown?.recentLogs.length ? <Muted>Nenhuma execução recente</Muted> : null}
        {shown?.recentLogs.map((log) => (
          <View key={log.id} style={{ gap: 2, paddingVertical: 4 }}>
            <Row gap={spacing.sm} style={{ justifyContent: "space-between" }}>
              <Text style={[font.small, { color: colors.text, flex: 1 }]} numberOfLines={1}>
                {soapPath(log.dataserver, log.process)}
              </Text>
              <Badge
                label={log.error ? "Erro" : String(log.status || "OK")}
                color={log.error ? colors.error : log.status && log.status < 400 ? colors.success : colors.muted}
              />
            </Row>
            <Muted numberOfLines={1}>
              {log.method} • {log.user?.name || "Sistema"} • {formatDateTime(log.createdAt)}
              {log.duration ? ` • ${ms(log.duration)}` : ""}
            </Muted>
          </View>
        ))}
      </Card>

      {data.access.soap ? <Totvs period={period} /> : null}
      {data.access.backups ? <Backups period={period} /> : null}
      {data.access.integrationsApi ? (
        <>
          <Background period={period} />
          <Rubeus period={period} />
          <Others period={period} />
        </>
      ) : null}
    </>
  )
}

type TotvsData = {
  windowLabel?: string | null
  kpis: {
    calls: number
    unidentified: number
    successRate: number
    failures: number
    avgMs: number
    medianMs: number
    p95Ms: number
    maxMs: number
  }
  daily: ChartRow[]
  latency: ChartRow[]
  byClient: { name: string; color: string; value: number; fail: number }[]
  byTbc: Named[]
  byService: Named[]
  byMethod: Named[]
  byErrorKind: Named[]
  byUser: Named[]
  slowest: {
    durationMs: number
    createdAt: string
    client: string
    method: string
    service: string
    error: string | null
  }[]
  heatmap: number[][]
}

type SectionProps = { period: TabProps["period"] }

function Totvs({ period }: SectionProps) {
  const query = useSection<TotvsData>("dashboard.totvs", period)
  return (
    <>
      <Heading
        title="TOTVS RM — chamadas SOAP"
        hint={`${query.data?.windowLabel ?? (period ? "Período selecionado" : "")}. Chamadas SOAP aos TBCs dos clientes que você acessa.`}
      />
      <TabBody query={query}>
        {(totvs) => (
          <>
            <KpiGrid>
              <KpiCard
                title="Chamadas"
                value={totvs.kpis.calls}
                hint={
                  totvs.kpis.unidentified > 0
                    ? `${count(totvs.kpis.unidentified)} sem cliente identificado (fora da conta)`
                    : "No período"
                }
              />
              <KpiCard
                title="Taxa de sucesso"
                value={totvs.kpis.calls > 0 ? percent(totvs.kpis.successRate) : "—"}
                tone={totvs.kpis.successRate < 95 ? "bad" : "good"}
                hint={`${count(totvs.kpis.failures)} falhas`}
              />
              <KpiCard
                title="Latência média"
                value={ms(totvs.kpis.avgMs)}
                hint={`Mediana ${ms(totvs.kpis.medianMs)} · P95 ${ms(totvs.kpis.p95Ms)}`}
              />
              <KpiCard title="Maior latência" value={ms(totvs.kpis.maxMs)} hint="Detalhes em Chamadas mais lentas" />
            </KpiGrid>
            <InsightChart
              title="Sucesso x falha por dia"
              data={totvs.daily}
              nameKey="day"
              series={OK_FAIL}
              stacked
              allowedKinds={["bar-v", "line"]}
            />
            <InsightChart
              title="Latência por dia (média e P95)"
              data={totvs.latency}
              nameKey="day"
              series={[
                { key: "avg", name: "Média", color: "cat-2" },
                { key: "p95", name: "P95", color: WARN_COLOR },
              ]}
              kind="line"
              allowedKinds={["line", "bar-v"]}
              valueFormatter={ms}
              emptyMessage="Sem medições de tempo"
            />
            <InsightChart
              title="Chamadas por cliente"
              data={colored(totvs.byClient)}
              series={VALUE}
              colorKey="color"
              kind="bar-h"
            />
            <InsightChart
              title="Falhas por cliente"
              data={totvs.byClient.map((c) => ({ name: c.name, value: c.fail }))}
              series={[{ key: "value", name: "Falhas", color: FAIL_COLOR }]}
              kind="bar-h"
              emptyMessage="Nenhuma falha no período"
            />
            <InsightChart title="Chamadas por TBC" data={totvs.byTbc} series={VALUE} kind="bar-h" />
            <InsightChart
              title="Chamadas por serviço (Web Service)"
              data={totvs.byService}
              series={VALUE}
              kind="donut"
            />
            <InsightChart title="Chamadas por método SOAP" data={totvs.byMethod} series={VALUE} kind="bar-h" />
            <InsightChart
              title="Principais tipos de erro"
              data={totvs.byErrorKind}
              series={[{ key: "value", name: "Falhas", color: FAIL_COLOR }]}
              kind="donut"
              emptyMessage="Nenhuma falha no período"
            />
            <InsightChart title="Chamadas por usuário" data={totvs.byUser} series={VALUE} kind="bar-h" />
            <InsightTable
              title="Chamadas mais lentas"
              rows={totvs.slowest}
              emptyMessage="Sem medições de tempo"
              initialSort={{ key: "durationMs", direction: "desc" }}
              columns={[
                { key: "client", label: "Cliente" },
                { key: "durationMs", label: "Duração", format: (r) => ms(r.durationMs) },
                { key: "createdAt", label: "Quando", format: (r) => formatDateTime(r.createdAt) },
                { key: "method", label: "Método" },
                { key: "error", label: "Resultado", format: (r) => r.error ?? "Sucesso" },
              ]}
            />
            <Heatmap
              title="Horário de pico (dia da semana × hora)"
              values={totvs.heatmap}
              rowLabels={WEEKDAYS}
              colLabels={HOURS}
              unit="chamadas"
            />
          </>
        )}
      </TabBody>
    </>
  )
}

type BackupsData = {
  kpis: { runs: number; errors: number; avgMinutes: number; overdueFilters: number }
  daily: ChartRow[]
  errorsByClient: Named[]
  byTrigger: Named[]
  overdue: { client: string; filter: string; lastBackupAt: string | null }[]
}

function Backups({ period }: SectionProps) {
  const query = useSection<BackupsData>("dashboard.backups", period)
  return (
    <>
      <Heading title="Backups de sentenças" hint="Execuções dos filtros para backup de sentenças" />
      <TabBody query={query}>
        {(backups) => (
          <>
            <KpiGrid>
              <KpiCard title="Execuções" value={backups.kpis.runs} />
              <KpiCard title="Com erro" value={backups.kpis.errors} tone={backups.kpis.errors > 0 ? "bad" : "good"} />
              <KpiCard title="Duração média" value={`${count(backups.kpis.avgMinutes)} min`} />
              <KpiCard
                title="Filtros atrasados"
                value={backups.kpis.overdueFilters}
                tone={backups.kpis.overdueFilters > 0 ? "warn" : "good"}
                hint="Agendados e sem rodar no horário"
              />
            </KpiGrid>
            <InsightChart
              title="Backups por dia e status"
              data={backups.daily}
              nameKey="day"
              series={[
                { key: "done", name: "Concluído", color: OK_COLOR },
                { key: "error", name: "Erro", color: FAIL_COLOR },
                { key: "running", name: "Em execução", color: WARN_COLOR },
              ]}
              stacked
              allowedKinds={["bar-v", "line"]}
            />
            <InsightChart
              title="Backups com erro por cliente"
              data={colored(backups.errorsByClient)}
              series={[{ key: "value", name: "Erros", color: FAIL_COLOR }]}
              colorKey="color"
              kind="bar-h"
              emptyMessage="Nenhum backup com erro"
            />
            <InsightChart title="Backups: manuais x agendados" data={backups.byTrigger} series={VALUE} kind="donut" />
            <InsightTable
              title="Filtros com backup atrasado"
              rows={backups.overdue}
              emptyMessage="Nenhum filtro atrasado"
              columns={[
                { key: "client", label: "Cliente" },
                { key: "filter", label: "Filtro" },
                {
                  key: "lastBackupAt",
                  label: "Último backup",
                  format: (r) => (r.lastBackupAt ? formatDateTime(r.lastBackupAt) : "Nunca"),
                  sortValue: (r) => r.lastBackupAt ?? "",
                },
              ]}
            />
          </>
        )}
      </TabBody>
    </>
  )
}

type BackgroundData = {
  jobs: { byType: ChartRow[]; avgWaitSeconds: number; retried: number }
  emails: { daily: ChartRow[] }
  fichaRuns: Named[]
}

function Background({ period }: SectionProps) {
  const query = useSection<BackgroundData>("dashboard.background", period)
  return (
    <>
      <Heading
        title="Processos em segundo plano, e-mails e fichas"
        hint="Tarefas internas, e-mails e automação de fichas"
      />
      <TabBody query={query}>
        {(bg) => (
          <>
            <InsightChart
              title="Tarefas em segundo plano por tipo e status"
              data={bg.jobs.byType}
              nameKey="type"
              series={[
                { key: "done", name: "Concluída", color: OK_COLOR },
                { key: "failed", name: "Falhou", color: FAIL_COLOR },
                { key: "running", name: "Em execução", color: WARN_COLOR },
                { key: "queued", name: "Na fila", color: "cat-3" },
              ]}
              kind="bar-h"
              allowedKinds={["bar-h", "bar-v"]}
              stacked
              emptyMessage="Nenhuma tarefa no período"
            />
            <InsightChart
              title="E-mails por dia e status"
              data={bg.emails.daily}
              nameKey="day"
              series={[
                { key: "sent", name: "Enviado", color: OK_COLOR },
                { key: "failed", name: "Falhou", color: FAIL_COLOR },
                { key: "skipped", name: "Ignorado", color: "cat-3" },
              ]}
              stacked
              allowedKinds={["bar-v", "line"]}
              emptyMessage="Nenhum e-mail no período"
            />
            <InsightChart
              title="Automação de fichas por resultado"
              data={bg.fichaRuns}
              series={VALUE}
              kind="donut"
              emptyMessage="Nenhuma execução no período"
            />
            <KpiGrid>
              <KpiCard
                title="Tarefas: espera média na fila"
                value={`${count(bg.jobs.avgWaitSeconds)}s`}
                hint={`${count(bg.jobs.retried)} com nova tentativa`}
              />
            </KpiGrid>
          </>
        )}
      </TabBody>
    </>
  )
}

type RubeusData = {
  kpis: { calls: number; successRate: number; failures: number; avgMs: number; generations: number; logsSynced: number }
  daily: ChartRow[]
  latency: ChartRow[]
  generationsByTool: Named[]
  generationsByClient: Named[]
  generationsDaily: ChartRow[]
  logsByCategory: (Named & { avgMs: number })[]
  logsByClient: Named[]
  logsByPortal: Named[]
  byIntegration: ChartRow[]
}

function Rubeus({ period }: SectionProps) {
  const query = useSection<RubeusData>("dashboard.rubeus", period)
  return (
    <>
      <Heading title="Rubeus" hint="Chamadas de API (login/acesso, PS e demais) e gerações das ferramentas Rubeus" />
      <TabBody query={query}>
        {(rubeus) => (
          <>
            <KpiGrid>
              <KpiCard title="Chamadas à API" value={rubeus.kpis.calls} hint="Org inteira (API sem cliente)" />
              <KpiCard
                title="Taxa de sucesso"
                value={rubeus.kpis.calls > 0 ? percent(rubeus.kpis.successRate) : "—"}
                tone={rubeus.kpis.successRate < 95 ? "bad" : "good"}
                hint={`${count(rubeus.kpis.failures)} falhas`}
              />
              <KpiCard title="Latência média" value={ms(rubeus.kpis.avgMs)} />
              <KpiCard
                title="Gerações salvas"
                value={rubeus.kpis.generations}
                hint={`${count(rubeus.kpis.logsSynced)} logs sincronizados`}
              />
            </KpiGrid>
            <InsightChart
              title="Rubeus: sucesso x falha por dia"
              data={rubeus.daily}
              nameKey="day"
              series={OK_FAIL}
              stacked
              allowedKinds={["bar-v", "line"]}
            />
            <InsightChart
              title="Rubeus: latência média por dia"
              data={rubeus.latency}
              nameKey="day"
              series={[{ key: "avg", name: "Média", color: "cat-2" }]}
              kind="line"
              allowedKinds={["line", "bar-v"]}
              valueFormatter={ms}
              emptyMessage="Sem medições de tempo"
            />
            <InsightChart title="Gerações por ferramenta" data={rubeus.generationsByTool} series={VALUE} kind="donut" />
            <InsightChart
              title="Gerações por cliente"
              data={colored(rubeus.generationsByClient)}
              series={VALUE}
              colorKey="color"
              kind="bar-h"
            />
            <InsightChart
              title="Gerações por dia"
              data={rubeus.generationsDaily}
              nameKey="day"
              series={[{ key: "total", name: "Gerações", color: "cat-2" }]}
              allowedKinds={["bar-v", "line"]}
            />
            <InsightChart
              title="Logs do Rubeus por categoria"
              data={rubeus.logsByCategory}
              series={VALUE}
              kind="bar-h"
            />
            <InsightChart
              title="Duração média por categoria (logs)"
              data={rubeus.logsByCategory}
              series={[{ key: "avgMs", name: "Duração média", color: WARN_COLOR }]}
              kind="bar-h"
              valueFormatter={ms}
            />
            <InsightChart
              title="Logs do Rubeus por cliente"
              data={colored(rubeus.logsByClient)}
              series={VALUE}
              colorKey="color"
              kind="bar-h"
            />
            <InsightChart title="Logs do Rubeus por portal" data={rubeus.logsByPortal} series={VALUE} kind="bar-h" />
            <InsightChart
              title="API: sucesso x falha por integração Rubeus"
              data={rubeus.byIntegration}
              series={OK_FAIL}
              stacked
            />
          </>
        )}
      </TabBody>
    </>
  )
}

function Others({ period }: SectionProps) {
  const query = useSection<{ byIntegration: ChartRow[] }>("dashboard.others", period)
  return (
    <>
      <Heading title="Outras integrações" hint="TPI, Cielo, IA, e-mail e Google Sheets" />
      <TabBody query={query}>
        {(others) => (
          <>
            <InsightChart
              title="Sucesso x falha por integração"
              data={others.byIntegration}
              series={OK_FAIL}
              kind="bar-h"
              allowedKinds={["bar-h", "bar-v"]}
              stacked
            />
            <InsightChart
              title="Latência média por integração"
              data={others.byIntegration}
              series={[{ key: "avgMs", name: "Média", color: "cat-2" }]}
              kind="bar-h"
              allowedKinds={["bar-h", "bar-v"]}
              valueFormatter={ms}
            />
          </>
        )}
      </TabBody>
    </>
  )
}
