/**
 * Tabs of the client dashboard (components/clients/dashboard/tabs.tsx): same procedures, KPIs and
 * charts, one under the other. Each tab loads its own data when it is opened.
 */
import { router, type Href } from "expo-router"
import type { ReactNode } from "react"
import { Text, View } from "react-native"

import type { PeriodValue } from "@/api/hooks"
import { useRpc } from "@/api/rpc"
import {
  brl,
  ChartSection,
  colored,
  FAIL_COLOR,
  Heatmap,
  hoursLabel,
  InsightChart,
  KpiCard,
  KpiGrid,
  ms,
  OK_COLOR,
  percent,
  WARN_COLOR,
  type ChartRow,
  type Series,
} from "@/components/charts"
import { Button, Card, ErrorState, Muted, Row, Skeleton, SkeletonList } from "@/components/ui"
import { formatDate } from "@/lib/format"
import { font, spacing, useTheme } from "@/theme/theme"

export type ClientAccess = {
  dashboard: boolean
  demands: boolean
  contracts: boolean
  projects: boolean
  finance: boolean
  integrations: boolean
  logs: boolean
  agenda: boolean
}

export type TabProps = { clientId: string; period: PeriodValue; access: ClientAccess; branchId?: string }

type Named = { name: string; value: number; color?: string | null }
const COUNT: Series[] = [{ key: "value", name: "Quantidade", color: "cat-1" }]
const HOURS: Series[] = [{ key: "value", name: "Horas", color: "cat-1" }]
export const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]
export const HOUR_LABELS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"))

/** Web Period ({ year, month? } | null) as the procedures take it. */
export const periodArg = (period: PeriodValue) =>
  period ? { year: period.year, ...(period.month ? { month: period.month } : {}) } : null

type QueryLike<T> = { data: T | undefined; isError: boolean; isFetching: boolean; refetch: () => unknown }

/** Loading / error / content of one tab (a refetch dims only the KPIs, never the whole screen). */
export function TabBody<T>({
  query,
  children,
}: {
  query: QueryLike<T>
  children: (data: T, pending: boolean) => ReactNode
}) {
  if (query.isError && !query.data) {
    return <ErrorState message="Não foi possível carregar os dados." onRetry={() => void query.refetch()} />
  }
  if (!query.data) return <SkeletonList count={4} height={90} />
  return <View style={{ gap: spacing.md }}>{children(query.data, query.isFetching)}</View>
}

// ── Visão geral ──────────────────────────────────────────────────────────────────────────────

type Overview = {
  errorsLastWeek: number | null
  openDemands: number | null
  contract: { used: number; contracted: number; percent: number } | null
  activeProjects: number | null
  soap: { calls: number; successRate: number } | null
  backups: { failing: number; filters: number } | null
  errorsDaily: ChartRow[] | null
  demandsMonthly: ChartRow[] | null
}

type Health = {
  score: number | null
  band: "healthy" | "attention" | "critical" | "no_data"
  lines: { factor: string; label: string; points: number }[]
  hiddenPoints: number
  lastSyncAt: string | null
}

const BAND: Record<Health["band"], { label: string; color: string }> = {
  healthy: { label: "Saudável", color: OK_COLOR },
  attention: { label: "Atenção", color: WARN_COLOR },
  critical: { label: "Crítico", color: FAIL_COLOR },
  no_data: { label: "Sem dados", color: "#64748b" },
}

/** Links of the overview (history, contracts, meetings, logs). */
export function clientLinks(clientId: string, access: ClientAccess): { label: string; href: Href }[] {
  const links: { label: string; href: Href }[] = [
    { label: "Histórico de gerações", href: { pathname: "/clients/[id]/history", params: { id: clientId } } },
  ]
  if (access.contracts)
    links.push({ label: "Contratos", href: { pathname: "/contracts", params: { client: clientId } } })
  if (access.agenda)
    links.push({ label: "Reuniões", href: { pathname: "/clients/[id]/meetings", params: { id: clientId } } })
  if (access.logs) {
    links.push({
      label: "Logs Inscrições e matrículas",
      href: { pathname: "/clients/[id]/logs", params: { id: clientId } },
    })
  }
  return links
}

function HealthCard({ clientId }: { clientId: string }) {
  const { colors } = useTheme()
  const query = useRpc<Health>("clients.health", [clientId])
  if (query.isError)
    return <ErrorState message="Não foi possível calcular a saúde." onRetry={() => void query.refetch()} />
  const data = query.data
  if (!data) return <Skeleton height={120} />
  const band = BAND[data.band]
  return (
    <Card style={{ gap: spacing.sm }}>
      <Text style={[font.body, { color: colors.text, fontWeight: "600" }]}>Saúde do cliente</Text>
      <Row gap={spacing.md}>
        <Text style={{ fontSize: 30, fontWeight: "700", color: band.color }}>{data.score ?? "—"}</Text>
        <Text style={[font.body, { color: colors.text, fontWeight: "600" }]}>{band.label}</Text>
      </Row>
      {data.band === "no_data" ? (
        <Muted>A nota aparece depois da primeira busca de erros concluída para este cliente.</Muted>
      ) : !data.lines.length && !data.hiddenPoints ? (
        <Muted>Nada está tirando pontos.</Muted>
      ) : (
        <View style={{ gap: 4 }}>
          {data.lines.map((line) => (
            <Row key={line.factor} style={{ justifyContent: "space-between" }} gap={spacing.md}>
              <Text style={[font.small, { color: colors.text, flex: 1 }]}>{line.label}</Text>
              <Muted>−{line.points.toLocaleString("pt-BR")}</Muted>
            </Row>
          ))}
          {data.hiddenPoints > 0 ? (
            <Row style={{ justifyContent: "space-between" }} gap={spacing.md}>
              <Muted style={{ flex: 1 }}>Outros dados que seu perfil não visualiza</Muted>
              <Muted>−{data.hiddenPoints}</Muted>
            </Row>
          ) : null}
        </View>
      )}
      {data.lastSyncAt ? <Muted>Última busca de erros: {formatDate(data.lastSyncAt.slice(0, 10))}</Muted> : null}
    </Card>
  )
}

export function OverviewTab({ clientId, access, branchId }: TabProps) {
  const query = useRpc<Overview>("clients.overview", [clientId, branchId ?? null])
  return (
    <View style={{ gap: spacing.md }}>
      <Row wrap gap={spacing.sm}>
        {clientLinks(clientId, access).map((link) => (
          <Button
            key={link.label}
            title={link.label}
            variant="secondary"
            compact
            onPress={() => router.push(link.href)}
          />
        ))}
      </Row>
      <HealthCard clientId={clientId} />
      <TabBody query={query}>
        {(data, pending) => (
          <>
            <KpiGrid>
              {data.errorsLastWeek !== null ? (
                <KpiCard
                  title="Erros na Rubeus (7 dias)"
                  value={data.errorsLastWeek}
                  tone={data.errorsLastWeek ? "bad" : "good"}
                  pending={pending}
                />
              ) : null}
              {data.openDemands !== null ? (
                <KpiCard
                  title="Demandas em aberto"
                  value={data.openDemands}
                  tone={data.openDemands ? "warn" : "good"}
                  pending={pending}
                />
              ) : null}
              {data.contract ? (
                <KpiCard
                  title="Horas do contrato no mês"
                  value={`${hoursLabel(data.contract.used)} / ${hoursLabel(data.contract.contracted)}`}
                  hint={`${percent(data.contract.percent)} consumido`}
                  tone={data.contract.percent >= 100 ? "bad" : data.contract.percent >= 80 ? "warn" : "good"}
                  pending={pending}
                />
              ) : null}
              {data.activeProjects !== null ? (
                <KpiCard title="Projetos ativos" value={data.activeProjects} pending={pending} />
              ) : null}
              {data.soap ? (
                <KpiCard
                  title="Sucesso SOAP (30 dias)"
                  value={data.soap.calls ? percent(data.soap.successRate) : "—"}
                  hint={`${data.soap.calls} chamadas`}
                  tone={!data.soap.calls ? "neutral" : data.soap.successRate >= 95 ? "good" : "warn"}
                  pending={pending}
                />
              ) : null}
              {data.backups ? (
                <KpiCard
                  title="Filtros com backup em erro"
                  value={`${data.backups.failing} de ${data.backups.filters}`}
                  tone={data.backups.failing ? "bad" : "good"}
                  pending={pending}
                />
              ) : null}
            </KpiGrid>
            {data.errorsDaily ? (
              <InsightChart
                title="Erros na Rubeus por dia (30 dias)"
                data={data.errorsDaily}
                nameKey="day"
                series={[{ key: "errors", name: "Erros", color: FAIL_COLOR }]}
                emptyMessage="Nenhum erro guardado no período"
              />
            ) : null}
            {data.demandsMonthly ? (
              <InsightChart
                title="Horas e demandas por mês"
                data={data.demandsMonthly}
                nameKey="month"
                series={[
                  { key: "horas", name: "Horas", color: "cat-1" },
                  { key: "demandas", name: "Demandas", color: "cat-2" },
                ]}
                kind="line"
              />
            ) : null}
          </>
        )}
      </TabBody>
    </View>
  )
}

// ── Integrações ──────────────────────────────────────────────────────────────────────────────

type Integrations = {
  windowLabel?: string | null
  soap: {
    kpis: { calls: number; failures: number; successRate: number; avgMs: number; p95Ms: number }
    daily: ChartRow[]
    latency: ChartRow[]
    byErrorKind: Named[]
    byTbc: Named[]
    byService: Named[]
    byMethod: Named[]
    byUser: Named[]
    heatmap: number[][]
  } | null
  backups: {
    kpis: { runs: number; errors: number; avgMinutes: number; overdueFilters: number }
    daily: ChartRow[]
    byTrigger: Named[]
    filtersLastBackup: Named[]
    filtersBySchedule: Named[]
    tbcLicense: Named[]
  } | null
  rubeus: { generationsByTool: Named[]; generationsDaily: ChartRow[] } | null
  share: { daily: ChartRow[]; outcomes: Named[] } | null
}

export function IntegrationsTab({ clientId, period }: TabProps) {
  const query = useRpc<Integrations>("clients.integrations", [clientId, periodArg(period)])
  return (
    <TabBody query={query}>
      {(data) => {
        const { soap, backups, rubeus, share } = data
        if (!soap && !backups && !rubeus && !share) {
          return <Muted>Você não tem permissão para ver os dados de integração.</Muted>
        }
        return (
          <>
            {data.windowLabel ? <Muted>{data.windowLabel}</Muted> : null}
            {soap ? (
              <ChartSection title="TOTVS (SOAP)">
                <KpiGrid>
                  <KpiCard title="Chamadas" value={soap.kpis.calls} />
                  <KpiCard title="Falhas" value={soap.kpis.failures} tone={soap.kpis.failures ? "bad" : "good"} />
                  <KpiCard title="Taxa de sucesso" value={soap.kpis.calls ? percent(soap.kpis.successRate) : "—"} />
                  <KpiCard title="Tempo médio" value={ms(soap.kpis.avgMs)} hint={`p95 ${ms(soap.kpis.p95Ms)}`} />
                </KpiGrid>
                <InsightChart
                  title="Sucesso e falha por dia"
                  data={soap.daily}
                  nameKey="day"
                  series={[
                    { key: "ok", name: "Sucesso", color: OK_COLOR },
                    { key: "fail", name: "Falha", color: FAIL_COLOR },
                  ]}
                  stacked
                />
                <InsightChart
                  title="Latência por dia"
                  data={soap.latency}
                  nameKey="day"
                  series={[
                    { key: "avg", name: "Média", color: "cat-1" },
                    { key: "p95", name: "p95", color: "cat-2" },
                  ]}
                  valueFormatter={ms}
                  kind="line"
                />
                <InsightChart
                  title="Tipos de erro"
                  data={colored(soap.byErrorKind)}
                  series={COUNT}
                  colorKey="color"
                  kind="donut"
                />
                <InsightChart
                  title="Chamadas por TBC"
                  data={colored(soap.byTbc)}
                  series={COUNT}
                  colorKey="color"
                  kind="bar-h"
                />
                <InsightChart
                  title="Chamadas por serviço"
                  data={colored(soap.byService)}
                  series={COUNT}
                  colorKey="color"
                  kind="bar-h"
                />
                <InsightChart
                  title="Chamadas por método"
                  data={colored(soap.byMethod)}
                  series={COUNT}
                  colorKey="color"
                  kind="bar-h"
                />
                {soap.byUser.length ? (
                  <InsightChart
                    title="Chamadas por usuário"
                    data={colored(soap.byUser)}
                    series={COUNT}
                    colorKey="color"
                    kind="bar-h"
                  />
                ) : null}
                <Heatmap
                  title="Horários de uso (SOAP)"
                  values={soap.heatmap}
                  rowLabels={WEEKDAYS}
                  colLabels={HOUR_LABELS}
                  unit="chamadas"
                />
              </ChartSection>
            ) : null}
            {backups ? (
              <ChartSection title="Backups e TBCs">
                <KpiGrid>
                  <KpiCard title="Execuções" value={backups.kpis.runs} />
                  <KpiCard title="Com erro" value={backups.kpis.errors} tone={backups.kpis.errors ? "bad" : "good"} />
                  <KpiCard title="Duração média" value={`${backups.kpis.avgMinutes} min`} />
                  <KpiCard
                    title="Filtros atrasados"
                    value={backups.kpis.overdueFilters}
                    tone={backups.kpis.overdueFilters ? "warn" : "good"}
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
                  stacked
                />
                <InsightChart
                  title="Disparo"
                  data={colored(backups.byTrigger.filter((r) => r.value))}
                  series={COUNT}
                  colorKey="color"
                  kind="donut"
                />
                <InsightChart
                  title="Último resultado por filtro"
                  data={colored(backups.filtersLastBackup)}
                  series={COUNT}
                  colorKey="color"
                  kind="donut"
                />
                <InsightChart
                  title="Agendamento dos filtros"
                  data={colored(backups.filtersBySchedule)}
                  series={COUNT}
                  colorKey="color"
                  kind="bar-h"
                />
                <InsightChart
                  title="Licença dos TBCs"
                  data={colored(backups.tbcLicense)}
                  series={COUNT}
                  colorKey="color"
                  kind="donut"
                />
              </ChartSection>
            ) : null}
            {rubeus || share ? (
              <ChartSection title="Rubeus e links compartilhados">
                {rubeus ? (
                  <>
                    <InsightChart
                      title="Documentos e análises por ferramenta"
                      data={colored(rubeus.generationsByTool)}
                      series={COUNT}
                      colorKey="color"
                      kind="bar-h"
                    />
                    <InsightChart
                      title="Gerações por dia"
                      data={rubeus.generationsDaily}
                      nameKey="day"
                      series={[{ key: "total", name: "Gerações", color: "cat-3" }]}
                      kind="line"
                    />
                  </>
                ) : null}
                {share ? (
                  <>
                    <InsightChart
                      title="Acessos aos links por dia"
                      data={share.daily}
                      nameKey="day"
                      series={[{ key: "acessos", name: "Acessos", color: "cat-7" }]}
                    />
                    <InsightChart
                      title="Resultado dos acessos"
                      data={colored(share.outcomes)}
                      series={COUNT}
                      colorKey="color"
                      kind="donut"
                    />
                  </>
                ) : null}
              </ChartSection>
            ) : null}
          </>
        )
      }}
    </TabBody>
  )
}

// ── Demandas ─────────────────────────────────────────────────────────────────────────────────

type Demands = {
  kpis: { count: number; hours: number; open: number; avgHours: number }
  monthly: ChartRow[]
  status: Named[]
  priority: Named[]
  weekdays: Named[]
  types: Named[]
  departments: Named[]
  requesters: Named[]
  tags: Named[]
  analysts: Named[] | null
}

export function DemandsTab({ clientId, period, branchId }: TabProps) {
  const query = useRpc<Demands>("clients.demands", [clientId, periodArg(period), branchId ?? null])
  return (
    <TabBody query={query}>
      {(data, pending) => (
        <>
          <KpiGrid>
            <KpiCard title="Demandas" value={data.kpis.count} pending={pending} />
            <KpiCard title="Horas" value={hoursLabel(data.kpis.hours)} pending={pending} />
            <KpiCard
              title="Em aberto"
              value={data.kpis.open}
              tone={data.kpis.open ? "warn" : "good"}
              pending={pending}
            />
            <KpiCard title="Média por demanda" value={hoursLabel(data.kpis.avgHours)} pending={pending} />
          </KpiGrid>
          <InsightChart
            title="Horas por mês: avulsas e projetos"
            data={data.monthly}
            nameKey="month"
            series={[
              { key: "avulsas", name: "Avulsas", color: "cat-1" },
              { key: "projetos", name: "Projetos", color: "cat-2" },
            ]}
            stacked
          />
          <InsightChart
            title="Demandas por mês"
            data={data.monthly}
            nameKey="month"
            series={[{ key: "demandas", name: "Demandas", color: "cat-3" }]}
            kind="line"
          />
          <InsightChart title="Status" data={colored(data.status)} series={COUNT} colorKey="color" kind="donut" />
          <InsightChart title="Prioridade" data={colored(data.priority)} series={COUNT} colorKey="color" kind="donut" />
          <InsightChart
            title="Dia da semana"
            data={data.weekdays.map((r) => ({ name: r.name, value: r.value }))}
            series={COUNT}
          />
          <InsightChart
            title="Horas por tipo"
            data={colored(data.types)}
            series={HOURS}
            colorKey="color"
            kind="bar-h"
          />
          <InsightChart
            title="Horas por setor"
            data={colored(data.departments)}
            series={HOURS}
            colorKey="color"
            kind="bar-h"
          />
          <InsightChart
            title="Demandas por solicitante"
            data={colored(data.requesters)}
            series={COUNT}
            colorKey="color"
            kind="bar-h"
          />
          <InsightChart title="Horas por tag" data={colored(data.tags)} series={HOURS} colorKey="color" kind="bar-h" />
          {data.analysts ? (
            <InsightChart
              title="Horas por analista"
              data={colored(data.analysts)}
              series={HOURS}
              colorKey="color"
              kind="bar-h"
            />
          ) : null}
        </>
      )}
    </TabBody>
  )
}

// ── Contratos ────────────────────────────────────────────────────────────────────────────────

type Contracts = {
  kpis: { activeContracts: number; monthlyHours: number; monthlyValue: number; usedInYear: number }
  usage: ChartRow[]
  extraHours: ChartRow[]
  alerts: ChartRow[]
}

export function ContractsTab({ clientId, period }: TabProps) {
  const query = useRpc<Contracts>("clients.contracts", [clientId, periodArg(period)])
  return (
    <TabBody query={query}>
      {(data, pending) => (
        <>
          <Muted>Os gráficos mensais mostram o ano {period?.year ?? "atual"}.</Muted>
          <KpiGrid>
            <KpiCard title="Contratos ativos" value={data.kpis.activeContracts} pending={pending} />
            <KpiCard title="Horas por mês" value={hoursLabel(data.kpis.monthlyHours)} pending={pending} />
            <KpiCard
              title="Valor mensal"
              value={data.kpis.monthlyValue ? brl(data.kpis.monthlyValue) : "—"}
              pending={pending}
            />
            <KpiCard title="Horas usadas no ano" value={hoursLabel(data.kpis.usedInYear)} pending={pending} />
          </KpiGrid>
          <InsightChart
            title="Contratado x usado"
            data={data.usage}
            nameKey="month"
            series={[
              { key: "contrato", name: "Contratado", color: "cat-1" },
              { key: "horas", name: "Usado", color: "cat-2" },
            ]}
            valueFormatter={hoursLabel}
          />
          <InsightChart
            title="Percentual consumido"
            data={data.usage}
            nameKey="month"
            series={[{ key: "percentual", name: "Consumo", color: "cat-7" }]}
            valueFormatter={percent}
            kind="line"
          />
          <InsightChart
            title="Horas extras por mês"
            data={data.extraHours}
            nameKey="month"
            series={[{ key: "horas", name: "Horas extras", color: "cat-4" }]}
          />
          <InsightChart
            title="Maior alerta de consumo"
            data={data.alerts}
            nameKey="month"
            series={[{ key: "maior", name: "Limite atingido", color: WARN_COLOR }]}
            valueFormatter={percent}
          />
        </>
      )}
    </TabBody>
  )
}

// ── Projetos ─────────────────────────────────────────────────────────────────────────────────

type Projects = {
  kpis: { projects: number; avgProgress: number; overdueTasks: number; openRisks: number }
  status: Named[]
  health: Named[]
  priority: Named[]
  progress: ChartRow[]
  budget: ChartRow[]
  taskStatus: Named[]
  completedMonthly: ChartRow[]
  hoursMonthly: ChartRow[]
  riskStatus: Named[]
  riskMatrix: number[][]
}

export function ProjectsTab({ clientId }: TabProps) {
  const query = useRpc<Projects>("clients.projects", [clientId])
  return (
    <TabBody query={query}>
      {(data, pending) => (
        <>
          <KpiGrid>
            <KpiCard title="Projetos" value={data.kpis.projects} pending={pending} />
            <KpiCard title="Progresso médio" value={percent(data.kpis.avgProgress)} pending={pending} />
            <KpiCard
              title="Tarefas atrasadas"
              value={data.kpis.overdueTasks}
              tone={data.kpis.overdueTasks ? "bad" : "good"}
              pending={pending}
            />
            <KpiCard
              title="Riscos abertos"
              value={data.kpis.openRisks}
              tone={data.kpis.openRisks ? "warn" : "good"}
              pending={pending}
            />
          </KpiGrid>
          <InsightChart
            title="Status dos projetos"
            data={colored(data.status)}
            series={COUNT}
            colorKey="color"
            kind="donut"
          />
          <InsightChart title="Saúde" data={colored(data.health)} series={COUNT} colorKey="color" kind="donut" />
          <InsightChart title="Prioridade" data={colored(data.priority)} series={COUNT} colorKey="color" kind="donut" />
          <InsightChart
            title="Progresso por projeto"
            data={data.progress}
            series={[{ key: "value", name: "Progresso", color: "cat-3" }]}
            valueFormatter={percent}
            kind="bar-h"
          />
          <InsightChart
            title="Horas: orçado, estimado e realizado"
            data={data.budget}
            series={[
              { key: "orcado", name: "Orçado", color: "cat-1" },
              { key: "estimado", name: "Estimado", color: "cat-2" },
              { key: "realizado", name: "Realizado", color: "cat-3" },
            ]}
            valueFormatter={hoursLabel}
            kind="bar-h"
          />
          <InsightChart
            title="Status das tarefas"
            data={colored(data.taskStatus)}
            series={COUNT}
            colorKey="color"
            kind="bar-h"
          />
          <InsightChart
            title="Tarefas concluídas por mês"
            data={data.completedMonthly}
            nameKey="month"
            series={[{ key: "concluidas", name: "Concluídas", color: OK_COLOR }]}
          />
          <InsightChart
            title="Horas apontadas por mês"
            data={data.hoursMonthly}
            nameKey="month"
            series={[{ key: "horas", name: "Horas", color: "cat-7" }]}
            valueFormatter={hoursLabel}
            kind="line"
          />
          <InsightChart
            title="Status dos riscos"
            data={colored(data.riskStatus)}
            series={COUNT}
            colorKey="color"
            kind="donut"
          />
          <Heatmap
            title="Matriz de riscos abertos (impacto x probabilidade)"
            values={data.riskMatrix}
            rowLabels={["I5", "I4", "I3", "I2", "I1"]}
            colLabels={["P1", "P2", "P3", "P4", "P5"]}
            unit="riscos"
            color={FAIL_COLOR}
            emptyMessage="Nenhum risco aberto"
          />
        </>
      )}
    </TabBody>
  )
}

// ── Financeiro ───────────────────────────────────────────────────────────────────────────────

type Finance = {
  kpis: { revenue: number; cost: number; expenses: number; margin: number; roi: number | null; hasRevenue: boolean }
  monthly: ChartRow[]
  analysts: { name: string; gross: number; color?: string | null }[]
  expensesByCategory: Named[]
}

export function FinanceTab({ clientId, period }: TabProps) {
  const query = useRpc<Finance>("clients.finance", [clientId, periodArg(period)])
  return (
    <TabBody query={query}>
      {(data, pending) => (
        <>
          <Muted>Somente o que está lançado para este cliente: despesas gerais da empresa não entram.</Muted>
          <KpiGrid>
            <KpiCard title="Receita" value={brl(data.kpis.revenue)} pending={pending} />
            <KpiCard title="Custo com analistas" value={brl(data.kpis.cost)} pending={pending} />
            <KpiCard title="Despesas" value={brl(data.kpis.expenses)} pending={pending} />
            <KpiCard
              title="Margem"
              value={data.kpis.hasRevenue ? brl(data.kpis.margin) : "—"}
              hint={data.kpis.hasRevenue ? `ROI ${percent(data.kpis.roi)}` : "Nenhum contrato com valor mensal"}
              tone={!data.kpis.hasRevenue ? "neutral" : data.kpis.margin >= 0 ? "good" : "bad"}
              pending={pending}
            />
          </KpiGrid>
          <InsightChart
            title="Receita, custo e despesas por mês"
            data={data.monthly}
            nameKey="label"
            series={[
              { key: "revenue", name: "Receita", color: "cat-1" },
              { key: "cost", name: "Custo", color: "cat-2" },
              { key: "expenses", name: "Despesas", color: "cat-4" },
            ]}
            valueFormatter={brl}
          />
          <InsightChart
            title="Margem por mês"
            data={data.monthly}
            nameKey="label"
            series={[{ key: "margin", name: "Margem", color: "cat-1" }]}
            valueFormatter={brl}
            allowedKinds={["bar-v", "line"]}
          />
          <InsightChart
            title="Custo por analista"
            data={colored(data.analysts.map((a) => ({ name: a.name, value: a.gross, color: a.color })))}
            series={[{ key: "value", name: "Custo", color: "cat-2" }]}
            colorKey="color"
            valueFormatter={brl}
            kind="bar-h"
          />
          <InsightChart
            title="Despesas por categoria"
            data={colored(data.expensesByCategory)}
            series={[{ key: "value", name: "Despesas", color: "cat-4" }]}
            colorKey="color"
            valueFormatter={brl}
            kind="donut"
          />
        </>
      )}
    </TabBody>
  )
}
