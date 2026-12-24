/** Visão Geral, Clientes and Demandas tabs (web dashboard-client.tsx + clients/demands insights). */
import { keepPreviousData } from "@tanstack/react-query"
import { router } from "expo-router"
import { useState } from "react"
import { Text, View } from "react-native"

import { useRpc } from "@/api/rpc"
import {
  InsightChart,
  KpiCard,
  KpiGrid,
  colored,
  hoursLabel,
  ms,
  percent,
  type ChartRow,
  type Series,
} from "@/components/charts"
import { PickerField } from "@/components/picker"
import { Badge, Card, ColorDot, Muted, ProgressBar, Row, SegmentedControl } from "@/components/ui"
import { formatNumber } from "@/lib/format"
import { TabBody } from "@/modules/clients/tabs"
import { font, spacing, useTheme } from "@/theme/theme"

import {
  Heading,
  USAGE_LEVEL_COLORS,
  USAGE_LEVEL_LABELS,
  VALUE,
  useSection,
  type Named,
  type TabProps,
  type UsageLevel,
} from "./shared"
import { ProjectKpis, usePortfolio } from "./projects"

const count = (value: number) => formatNumber(value, 0)

export function OverviewTab({ period, data, pending }: TabProps) {
  const { colors } = useTheme()
  const { stats, chartData } = data
  const dailyAverage = chartData.length
    ? chartData.reduce((sum, row) => sum + Number(row.calls ?? 0), 0) / chartData.length
    : 0
  const inPeriod = period ? "no Período" : "Hoje"
  const portfolio = usePortfolio(data.access.projects)

  return (
    <>
      <KpiGrid>
        <KpiCard title="Clientes Ativos" value={stats.totalClients} hint={`Total: ${stats.clientCount}`} />
        <KpiCard title="TBCs Ativos" value={stats.totalTbcs} hint="Conexões configuradas" />
        <KpiCard title="Usuários Ativos" value={stats.totalUsers} hint="Cadastrados no sistema" />
        <KpiCard
          pending={pending}
          title={`Integrações ${inPeriod}`}
          value={stats.todaySoapCalls}
          hint="Chamadas SOAP"
        />
        <KpiCard
          pending={pending}
          title="Taxa de Sucesso"
          value={stats.todaySoapCalls > 0 ? percent(stats.successRate) : "—"}
          hint={period ? "No período" : "Hoje"}
          tone="good"
        />
        <KpiCard
          pending={pending}
          title={`Falhas ${inPeriod}`}
          value={stats.failedToday}
          hint={stats.failedToday > 0 ? "Revisar integrações" : "Nenhuma falha"}
          tone="bad"
        />
        <KpiCard
          pending={pending}
          title="Tempo Médio"
          value={ms(stats.avgDuration)}
          hint={`Mediana ${ms(stats.medianDuration)} · resposta SOAP`}
        />
        <KpiCard
          pending={pending}
          title="Média diária"
          value={`${formatNumber(dailyAverage, 1)}/dia`}
          hint={
            chartData.length
              ? `Chamadas ÷ ${chartData.length} dias ${period ? "do período" : "(últimos 7)"}, com os dias sem chamada`
              : "Sem chamadas no período"
          }
        />
      </KpiGrid>
      <Muted>
        Números SOAP dos clientes que você acessa.
        {stats.unidentifiedSoapCalls > 0
          ? ` ${count(stats.unidentifiedSoapCalls)} chamadas sem cliente identificado ficam de fora.`
          : ""}
      </Muted>

      {portfolio.data ? <ProjectKpis kpis={portfolio.data.kpis} /> : null}

      <Heading
        title={`Consumo dos Contratos — ${data.contractsUsageMonthLabel}`}
        hint="Contratos vinculados a você, do maior para o menor consumo"
      />
      {data.contractsUsage.length === 0 ? (
        <Muted>Nenhum contrato vigente vinculado</Muted>
      ) : (
        data.contractsUsage.map((c) => (
          <Card
            key={c.clientId}
            onPress={() => router.push({ pathname: "/crud/[entity]", params: { entity: "contracts" } })}
          >
            <Row style={{ justifyContent: "space-between" }} gap={spacing.sm}>
              <Row gap={6} style={{ flex: 1 }}>
                <ColorDot color={c.clientColor} />
                <Text style={[font.body, { color: colors.text, fontWeight: "600", flex: 1 }]} numberOfLines={1}>
                  {c.clientName}
                </Text>
              </Row>
              <Badge label={USAGE_LEVEL_LABELS[c.level]} color={USAGE_LEVEL_COLORS[c.level]} />
            </Row>
            <ProgressBar value={c.percent} color={USAGE_LEVEL_COLORS[c.level]} />
            <Muted>
              {hoursLabel(c.usedHours)} de {hoursLabel(c.contractedHours)} · {percent(c.percent)}
              {c.extraHours > 0 ? ` · base ${hoursLabel(c.baseHours)} + ${hoursLabel(c.extraHours)} extras` : ""}
            </Muted>
          </Card>
        ))
      )}
    </>
  )
}

// ── Clientes/TBCs/Filtros ──────────────────────────────────────────────────────────────────────

type ClientsInsightsData = {
  newClientsByMonth: ChartRow[]
  tbcsByClient: Named[]
  tbcLicense: Named[]
  filtersLastBackup: Named[]
  filtersBySchedule: Named[]
}

export function ClientsTab({ data }: TabProps) {
  const query = useSection<ClientsInsightsData>("dashboard.clients")
  return (
    <>
      <InsightChart
        title="Clientes por Status"
        data={colored(data.clientStatusData)}
        series={VALUE}
        colorKey="color"
        kind="donut"
      />
      <InsightChart
        title="TBCs por Status"
        data={colored(data.tbcStatusData)}
        series={VALUE}
        colorKey="color"
        kind="donut"
      />
      <InsightChart
        title="Filtros para backup por Status"
        data={colored(data.filterStatusData)}
        series={VALUE}
        colorKey="color"
        kind="donut"
      />
      <Heading title="Clientes, TBCs e filtros" hint="Situação atual dos cadastros dos clientes que você acessa" />
      <TabBody query={query}>
        {(insights) => (
          <>
            <InsightChart
              title="Clientes novos por mês (12 meses)"
              data={insights.newClientsByMonth}
              nameKey="month"
              series={VALUE}
              allowedKinds={["bar-v", "line"]}
            />
            <InsightChart
              title="TBCs ativos por cliente"
              data={colored(insights.tbcsByClient)}
              series={VALUE}
              colorKey="color"
              kind="bar-h"
              emptyMessage="Nenhum TBC ativo"
            />
            <InsightChart
              title="TBCs com e sem licença"
              data={colored(insights.tbcLicense)}
              series={VALUE}
              colorKey="color"
              kind="donut"
              emptyMessage="Nenhum TBC ativo"
            />
            <InsightChart
              title="Filtros por resultado do último backup"
              data={colored(insights.filtersLastBackup)}
              series={VALUE}
              colorKey="color"
              kind="donut"
              emptyMessage="Nenhum filtro ativo"
            />
            <InsightChart
              title="Filtros por agendamento"
              data={insights.filtersBySchedule}
              series={VALUE}
              kind="bar-h"
              emptyMessage="Nenhum filtro ativo"
            />
          </>
        )}
      </TabBody>
    </>
  )
}

// ── Demandas ───────────────────────────────────────────────────────────────────────────────────

type DemandsInsightsData = {
  monthly: ChartRow[]
  hoursByClientMonthly: ChartRow[]
  clientSeries: Series[]
  extraHoursMonthly: ChartRow[]
  backlogByPriority: Named[]
  hoursByType: Named[]
  hoursByTag: Named[]
}

export function DemandsTab({ period, data, pending }: TabProps) {
  const query = useSection<DemandsInsightsData>("dashboard.demands", period)
  const levels = new Map<UsageLevel, number>()
  for (const c of data.contractsUsage) levels.set(c.level, (levels.get(c.level) ?? 0) + 1)
  const RANKING: Series[] = [
    { key: "contratadas", name: "Horas contratadas", color: "cat-1" },
    { key: "gastas", name: "Horas gastas", color: "cat-2" },
  ]

  return (
    <>
      <InsightChart
        pending={pending}
        title="Ranking de Clientes — Horas Gastas x Horas Contratadas"
        data={data.clientHoursRanking}
        series={RANKING}
        kind="bar-h"
        valueFormatter={hoursLabel}
        emptyMessage="Nenhum contrato ou demanda registrada"
      />
      <YearlyUsageChart year={period?.year ?? new Date().getFullYear()} />
      <InsightChart
        title="Demandas por Status"
        data={colored(data.demandsByStatus)}
        series={VALUE}
        colorKey="color"
        kind="donut"
        emptyMessage="Nenhuma demanda cadastrada"
      />
      <InsightChart
        title="Demandas por Prioridade"
        data={colored(data.demandsByPriority)}
        series={VALUE}
        colorKey="color"
        kind="donut"
        emptyMessage="Nenhuma demanda registrada"
      />
      <InsightChart
        title="Demandas por Tipo"
        data={colored(data.demandsByType)}
        series={VALUE}
        colorKey="color"
        kind="donut"
        emptyMessage="Nenhuma demanda registrada"
      />
      <InsightChart
        title="Demandas por Tag"
        data={colored(data.demandsByTag)}
        series={VALUE}
        colorKey="color"
        kind="donut"
        emptyMessage="Nenhuma demanda com tags"
      />
      <InsightChart
        title="Demandas por Analista"
        data={data.demandsByAnalyst}
        series={VALUE}
        kind="donut"
        emptyMessage="Nenhuma demanda atribuída"
      />
      <InsightChart
        title="Demandas por Cliente"
        data={colored(data.demandsByClient)}
        series={VALUE}
        colorKey="color"
        kind="bar-h"
        emptyMessage="Nenhuma demanda registrada"
      />
      <InsightChart
        title="Sentenças Padrões por Categoria"
        data={colored(data.sentencesByCategory)}
        series={VALUE}
        colorKey="color"
        kind="donut"
        emptyMessage="Nenhuma sentença cadastrada"
      />

      <Heading title="Volume e horas" hint={period ? "Meses do ano selecionado" : "Últimos 12 meses"} />
      <TabBody query={query}>
        {(insights) => (
          <>
            <InsightChart
              title="Demandas por mês"
              data={insights.monthly}
              nameKey="month"
              series={[{ key: "demandas", name: "Demandas", color: "cat-2" }]}
              allowedKinds={["bar-v", "line"]}
            />
            <InsightChart
              title="Horas lançadas por mês"
              data={insights.monthly}
              nameKey="month"
              series={[{ key: "horas", name: "Horas", color: "cat-6" }]}
              kind="line"
              allowedKinds={["line", "bar-v"]}
              valueFormatter={hoursLabel}
            />
            <InsightChart
              title="Horas por cliente por mês"
              data={insights.hoursByClientMonthly}
              nameKey="month"
              series={insights.clientSeries}
              stacked
              allowedKinds={["bar-v", "line"]}
              valueFormatter={hoursLabel}
              emptyMessage="Nenhuma hora lançada"
            />
            <InsightChart
              title="Horas extras compradas por mês"
              data={insights.extraHoursMonthly}
              nameKey="month"
              series={[{ key: "horas", name: "Horas extras", color: "chart-warning" }]}
              allowedKinds={["bar-v", "line"]}
              valueFormatter={hoursLabel}
              emptyMessage="Nenhuma hora extra"
            />
            <Heading title="Distribuição e backlog" hint="Onde as horas são gastas e o que está em aberto" />
            <InsightChart
              title="Backlog aberto por prioridade"
              data={colored(insights.backlogByPriority)}
              series={VALUE}
              colorKey="color"
              emptyMessage="Nenhuma demanda em aberto"
            />
            <InsightChart
              title="Horas por tipo de demanda"
              data={colored(insights.hoursByType)}
              series={[{ key: "value", name: "Horas" }]}
              colorKey="color"
              kind="bar-h"
              valueFormatter={hoursLabel}
              emptyMessage="Nenhuma hora lançada"
            />
            <InsightChart
              title="Horas por tag"
              data={colored(insights.hoursByTag)}
              series={[{ key: "value", name: "Horas" }]}
              colorKey="color"
              kind="bar-h"
              valueFormatter={hoursLabel}
              emptyMessage="Nenhuma demanda com tags"
            />
            <InsightChart
              title="Contratos por nível de consumo"
              data={[...levels].map(([level, value]) => ({
                name: USAGE_LEVEL_LABELS[level],
                value,
                color: USAGE_LEVEL_COLORS[level],
              }))}
              series={[{ key: "value", name: "Contratos" }]}
              colorKey="color"
              kind="donut"
              emptyMessage="Nenhum contrato vigente"
            />
          </>
        )}
      </TabBody>
    </>
  )
}

// ── Consumo do contrato no ano (contract-usage-year-chart.tsx) ─────────────────────────────────

type YearRow = {
  month: string
  horas: number
  contrato: number
  percentual: number
  breakdown: {
    client: string
    color: string
    horas: number
    contrato: number
    percentual: number
    analysts: { name: string; horas: number }[]
  }[]
}
type UsageOptions = {
  clients: { id: string; name: string; color: string }[]
  analysts: { id: string; name: string; color: string }[]
  branches: { id: string; clientId: string; name: string; color: string; status: boolean }[]
}

/** Month by month of one year; the web tooltip's breakdown is the list of the chosen month below. */
export function YearlyUsageChart({ year, withAnalyst }: { year: number; withAnalyst?: boolean }) {
  const { colors } = useTheme()
  const [clientId, setClientId] = useState("all")
  const [analystId, setAnalystId] = useState("all")
  const [branchId, setBranchId] = useState("all")
  const [measure, setMeasure] = useState<"percent" | "hours">("percent")
  const [month, setMonth] = useState<string | null>(null)
  const options = useRpc<UsageOptions>("dashboard.usageOptions", [], { staleTime: 5 * 60_000 })
  const query = useRpc<YearRow[]>(
    "dashboard.yearlyUsage",
    [{ clientId, year, analystId: withAnalyst && analystId !== "all" ? analystId : null, branchId: branchId !== "all" ? branchId : null }],
    { placeholderData: keepPreviousData }
  )
  const branches = (options.data?.branches ?? []).filter((b) => b.clientId === clientId && (b.status || b.id === branchId))
  const rows = query.data ?? []
  const horas = rows.reduce((sum, r) => sum + r.horas, 0)
  const contrato = rows.reduce((sum, r) => sum + r.contrato, 0)
  const clientName =
    clientId === "all" ? "Todos os clientes" : (options.data?.clients.find((c) => c.id === clientId)?.name ?? "cliente")
  const analystName =
    analystId === "all" ? "Todos os analistas" : options.data?.analysts.find((a) => a.id === analystId)?.name
  const title = `Consumo do contrato em ${year} — ${clientName}${withAnalyst ? ` · ${analystName}` : ""} (${hoursLabel(horas)} de ${hoursLabel(contrato)} · ${percent(contrato > 0 ? Math.floor((horas / contrato) * 1000 + 1e-6) / 10 : 0)})`
  const chosen = rows.find((r) => r.month === month)

  return (
    <View style={{ gap: spacing.sm }}>
      <PickerField
        label="Cliente"
        options={[{ id: "all", name: "Todos os clientes" }, ...(options.data?.clients ?? [])]}
        value={[clientId]}
        onChange={(v) => {
          setClientId(v[0] ?? "all")
          setBranchId("all")
        }}
      />
      {branches.length > 0 ? (
        <PickerField
          label="Filial"
          options={[{ id: "all", name: "Todas as filiais" }, ...branches]}
          value={[branchId]}
          onChange={(v) => setBranchId(v[0] ?? "all")}
        />
      ) : null}
      {withAnalyst ? (
        <PickerField
          label="Analista"
          options={[{ id: "all", name: "Todos os analistas" }, ...(options.data?.analysts ?? [])]}
          value={[analystId]}
          onChange={(v) => setAnalystId(v[0] ?? "all")}
        />
      ) : null}
      <SegmentedControl<"percent" | "hours">
        options={[
          { value: "percent", label: "Percentual" },
          { value: "hours", label: "Horas" },
        ]}
        value={measure}
        onChange={setMeasure}
      />
      <InsightChart
        pending={query.isPending}
        title={title}
        data={rows.map((r) => ({ month: r.month, horas: r.horas, contrato: r.contrato, percentual: r.percentual }))}
        nameKey="month"
        series={
          measure === "percent"
            ? [{ key: "percentual", name: "% do contrato consumido", color: "cat-2" }]
            : [
                { key: "contrato", name: "Horas do contrato (fixas + excedentes)", color: "cat-1" },
                { key: "horas", name: "Horas de demandas", color: "cat-2" },
              ]
        }
        allowedKinds={["bar-v", "line", "bar-h"]}
        valueFormatter={measure === "percent" ? percent : hoursLabel}
        emptyMessage="Sem dados para o ano"
      />
      {rows.length ? (
        <PickerField
          label="Detalhe do mês"
          options={rows.map((r) => ({ id: r.month, name: r.month }))}
          value={month ? [month] : []}
          onChange={(v) => setMonth(v[0] ?? null)}
          placeholder="Escolha um mês"
          clearable
        />
      ) : null}
      {chosen ? (
        <Card>
          {chosen.breakdown.length === 0 ? <Muted>Sem demandas nem contrato no mês.</Muted> : null}
          {chosen.breakdown.map((c) => (
            <View key={c.client} style={{ gap: 2 }}>
              <Row gap={6}>
                <ColorDot color={c.color} />
                <Text style={[font.body, { color: colors.text, fontWeight: "600", flex: 1 }]} numberOfLines={1}>
                  {c.client}
                </Text>
              </Row>
              <Muted>
                {c.contrato > 0
                  ? `${hoursLabel(c.horas)} de ${hoursLabel(c.contrato)} · ${percent(c.percentual)}`
                  : `${hoursLabel(c.horas)} · sem contrato`}
              </Muted>
              {c.analysts.map((a) => (
                <Row key={a.name} style={{ justifyContent: "space-between", paddingLeft: spacing.md }}>
                  <Muted>{a.name}</Muted>
                  <Muted>{hoursLabel(a.horas)}</Muted>
                </Row>
              ))}
            </View>
          ))}
        </Card>
      ) : null}
    </View>
  )
}
