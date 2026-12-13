/** Analistas and Financeiro tabs (web analyst-dashboard-tab.tsx and finance-tab.tsx). */
import { router } from "expo-router"
import { useState } from "react"
import { Text, View } from "react-native"

import {
  InsightChart,
  InsightTable,
  KpiCard,
  KpiGrid,
  brl,
  hoursLabel,
  percent,
  type ChartRow,
  type Series,
} from "@/components/charts"
import { Button, Card, ColorDot, Muted, Row } from "@/components/ui"
import { TabBody } from "@/modules/clients/tabs"
import { font, spacing, useTheme } from "@/theme/theme"

import { YearlyUsageChart } from "./overview"
import { Heading, useSection, type AnalystUsage, type AnalystValues, type TabProps } from "./shared"

// ── Analistas ──────────────────────────────────────────────────────────────────────────────────

export function AnalystsTab({ period, data }: TabProps) {
  return (
    <>
      <YearlyUsageChart year={period?.year ?? new Date().getFullYear()} withAnalyst />
      {data.analystsUsage.length === 0 ? (
        <Muted>Nenhum contrato com analistas vinculados no período.</Muted>
      ) : (
        data.analystsUsage.map((analyst) => (
          <AnalystCard key={analyst.analystId} analyst={analyst} periodLabel={data.contractsUsageMonthLabel} />
        ))
      )}
    </>
  )
}

/** The web accordion: tap the analyst to open their charts and values per contract. */
function AnalystCard({ analyst, periodLabel }: { analyst: AnalystUsage; periodLabel: string }) {
  const { colors } = useTheme()
  const [open, setOpen] = useState(false)
  return (
    <>
      <Card onPress={() => setOpen((v) => !v)}>
        <Row gap={spacing.sm}>
          <ColorDot color={analyst.analystColor} />
          <Text style={[font.body, { color: colors.text, fontWeight: "600", flex: 1 }]} numberOfLines={1}>
            {analyst.analystName}
          </Text>
          <Muted>{open ? "Fechar" : "Ver"}</Muted>
        </Row>
        <Muted>
          {analyst.contracts.length} contrato(s) · {brl(analyst.totals.valueTotal)} ({periodLabel})
        </Muted>
      </Card>
      {open ? (
        <>
          <InsightChart
            title={`Horas normais x excedentes por contrato (${periodLabel})`}
            data={analyst.contracts.map((c) => ({
              name: c.clientName,
              normal: c.hoursNormal,
              excedente: c.hoursExcess,
            }))}
            series={[
              { key: "normal", name: "Horas normais", color: "cat-1" },
              { key: "excedente", name: "Horas excedentes", color: "chart-critical" },
            ]}
            valueFormatter={hoursLabel}
            emptyMessage="Nenhum contrato no período."
          />
          <InsightChart
            title={`Valor normal x excedente por contrato (${periodLabel})`}
            data={analyst.contracts.map((c) => ({
              name: c.clientName,
              valorNormal: c.valueNormal,
              valorExcedente: c.valueExcess,
            }))}
            series={[
              { key: "valorNormal", name: "Valor normal (R$)", color: "cat-2" },
              { key: "valorExcedente", name: "Valor excedente (R$)", color: "chart-critical" },
            ]}
            kind="bar-h"
            valueFormatter={brl}
            emptyMessage="Nenhum contrato no período."
          />
          {analyst.contracts.map((c) => (
            <Values key={c.contractId} label={c.clientName} color={c.clientColor} values={c} />
          ))}
          <Values label="Total" values={analyst.totals} />
        </>
      ) : null}
    </>
  )
}

function Values({ label, color, values }: { label: string; color?: string; values: AnalystValues }) {
  const { colors } = useTheme()
  const lines: [string, string, boolean?][] = [
    ["Horas normais", hoursLabel(values.hoursNormal)],
    ["Horas excedentes", hoursLabel(values.hoursExcess), values.hoursExcess > 0],
    ["Valor normal", brl(values.valueNormal)],
    ["Valor excedente", brl(values.valueExcess), values.valueExcess > 0],
  ]
  return (
    <Card>
      <Row gap={spacing.sm}>
        {color ? <ColorDot color={color} /> : null}
        <Text style={[font.body, { color: colors.text, fontWeight: "600", flex: 1 }]} numberOfLines={1}>
          {label}
        </Text>
        <Text style={[font.body, { color: colors.text, fontWeight: "700" }]}>{brl(values.valueTotal)}</Text>
      </Row>
      {lines.map(([name, value, excess]) => (
        <Row key={name} style={{ justifyContent: "space-between" }}>
          <Muted>{name}</Muted>
          <Text style={[font.small, { color: excess ? colors.error : colors.text }]}>{value}</Text>
        </Row>
      ))}
    </Card>
  )
}

// ── Financeiro ─────────────────────────────────────────────────────────────────────────────────

type FinanceData = {
  kpis: {
    revenue: number
    cost: number
    expenses: number
    margin: number
    roi: number | null
    netToAnalysts: number
    taxTotal: number
    hasRevenue: boolean
    clientsWithoutRevenue: number
  }
  monthly: ChartRow[]
  expensesByCategory: { name: string; value: number }[]
  clients: {
    clientId: string
    name: string
    color: string
    revenue: number
    cost: number
    expenses: number
    margin: number
    roi: number | null
  }[]
  analysts: {
    name: string
    taxRate: number | null
    hoursNormal: number
    hoursExcess: number
    gross: number
    tax: number
    net: number
  }[]
  analystClients: {
    analystName: string
    clientId: string
    clientName: string
    clientColor: string
    hours: number
    gross: number
    tax: number
    net: number
  }[]
}

const MONEY: Series[] = [
  { key: "revenue", name: "Receita", color: "chart-good" },
  { key: "cost", name: "Custo de analistas", color: "cat-2" },
  { key: "expenses", name: "Despesas", color: "chart-warning" },
]

export function FinanceTab({ period, data }: TabProps) {
  const query = useSection<FinanceData>("dashboard.finance", period)
  const periodLabel = period
    ? period.month
      ? "Mês selecionado"
      : `Ano ${period.year}`
    : `Mês atual (${data.contractsUsageMonthLabel})`

  return (
    <>
      <Muted>
        {periodLabel}. Valor/hora do analista é o que ele recebe (bruto); o imposto usa a alíquota de desconto
        cadastrada no analista. Receita vem do campo “Valor mensal” de cada contrato (a coluna “Custo (analistas)” dos
        contratos não é receita).
      </Muted>
      <TabBody query={query}>{(finance) => <Finance finance={finance} />}</TabBody>
    </>
  )
}

function Finance({ finance }: { finance: FinanceData }) {
  const { kpis } = finance
  const noRevenue = !kpis.hasRevenue
  const contracts = () => router.push({ pathname: "/crud/[entity]", params: { entity: "contracts" } })

  const byClient = new Map<string, { name: string; color: string; value: number }>()
  for (const row of finance.analystClients) {
    const entry = byClient.get(row.clientId) ?? { name: row.clientName, color: row.clientColor, value: 0 }
    entry.value += row.net
    byClient.set(row.clientId, entry)
  }
  const netByClient = [...byClient.values()]
    .sort((a, b) => b.value - a.value)
    .map((c) => ({ ...c, value: Math.round(c.value * 100) / 100 }))
  const clientsChart = finance.clients.map((c) => ({
    name: c.name,
    revenue: c.revenue,
    cost: c.cost,
    expenses: c.expenses,
  }))

  return (
    <View style={{ gap: spacing.md }}>
      {noRevenue ? (
        <>
          <Muted>Nenhum contrato do período tem valor mensal, então margem e ROI não são calculados.</Muted>
          <Button title="Abrir contratos" variant="secondary" compact onPress={contracts} />
        </>
      ) : null}
      <KpiGrid>
        <KpiCard title="Receita" value={brl(kpis.revenue)} hint="Valor mensal dos contratos" />
        <KpiCard title="Custo de analistas" value={brl(kpis.cost)} hint="Horas × valor/hora (bruto)" />
        <KpiCard title="Despesas" value={brl(kpis.expenses)} hint="Cadastro de despesas" tone="warn" />
        <KpiCard
          title="Margem"
          value={noRevenue ? "Sem receita" : brl(kpis.margin)}
          hint={
            noRevenue
              ? "Informe o valor mensal nos contratos"
              : kpis.clientsWithoutRevenue > 0
                ? `Inclui o custo de ${kpis.clientsWithoutRevenue} cliente(s) sem receita cadastrada`
                : "Receita − custo − despesas"
          }
          tone={noRevenue ? "neutral" : kpis.margin >= 0 ? "good" : "bad"}
        />
        <KpiCard
          title="ROI"
          value={noRevenue ? "Sem receita" : percent(kpis.roi)}
          hint={noRevenue ? "Informe o valor mensal nos contratos" : "Margem ÷ (custo + despesas)"}
          tone={kpis.roi == null ? "neutral" : kpis.roi >= 0 ? "good" : "bad"}
        />
        <KpiCard title="Líquido aos analistas" value={brl(kpis.netToAnalysts)} hint="Depois do imposto" tone="good" />
        <KpiCard title="Imposto retido" value={brl(kpis.taxTotal)} hint="Alíquota de cada analista" />
        <KpiCard title="Analistas pagos" value={finance.analysts.length} hint="Com horas no período" />
      </KpiGrid>

      <Heading title="Resultado" hint="Evolução por mês no período selecionado" />
      <InsightChart
        title="Receita x custo x despesas por mês"
        data={finance.monthly}
        nameKey="label"
        series={MONEY}
        allowedKinds={["bar-v", "line"]}
        valueFormatter={brl}
        emptyMessage="Nenhum dado financeiro no período"
      />
      <InsightChart
        title="Margem por mês"
        data={noRevenue ? [] : finance.monthly}
        nameKey="label"
        series={[{ key: "margin", name: "Margem", color: "cat-2" }]}
        kind="line"
        allowedKinds={["line", "bar-v"]}
        valueFormatter={brl}
        emptyMessage={
          noRevenue ? "Sem receita cadastrada: não há margem a calcular" : "Nenhum dado financeiro no período"
        }
      />
      <InsightChart
        title="Bruto do analista: imposto x líquido por mês"
        data={finance.monthly}
        nameKey="label"
        series={[
          { key: "net", name: "Líquido do analista", color: "chart-good" },
          { key: "tax", name: "Imposto", color: "cat-8" },
        ]}
        stacked
        allowedKinds={["bar-v", "line"]}
        valueFormatter={brl}
        emptyMessage="Nenhum pagamento a analistas no período"
      />
      <InsightChart
        title="Despesas por categoria"
        data={finance.expensesByCategory}
        series={[{ key: "value", name: "Valor", color: "cat-2" }]}
        kind="donut"
        valueFormatter={brl}
        emptyMessage="Nenhuma despesa no período"
      />

      <Heading title="Clientes" hint="Clientes com contrato, horas ou despesas no período" />
      <InsightChart
        title="Receita x custo x despesas por cliente"
        data={clientsChart}
        series={MONEY}
        kind="bar-h"
        allowedKinds={["bar-h", "bar-v"]}
        valueFormatter={brl}
        emptyMessage="Nenhum cliente com contrato ou horas no período"
      />
      <InsightChart
        title="ROI por cliente (%)"
        data={finance.clients.filter((c) => c.roi != null).map((c) => ({ name: c.name, roi: c.roi ?? 0 }))}
        series={[{ key: "roi", name: "ROI (%)", color: "cat-2" }]}
        kind="bar-h"
        allowedKinds={["bar-h", "bar-v"]}
        valueFormatter={percent}
        emptyMessage="Nenhum cliente com receita cadastrada e gastos no período"
      />
      <InsightChart
        title="O que os analistas recebem por cliente (líquido)"
        data={netByClient}
        series={[{ key: "value", name: "Líquido a receber", color: "chart-good" }]}
        colorKey="color"
        kind="bar-h"
        valueFormatter={brl}
        emptyMessage="Nenhuma hora lançada no período"
      />
      <InsightChart
        title="Bruto, imposto e líquido por analista"
        data={finance.analysts.map((a) => ({ name: a.name, gross: a.gross, tax: a.tax, net: a.net }))}
        series={[
          { key: "gross", name: "Bruto", color: "cat-2" },
          { key: "tax", name: "Imposto", color: "cat-8" },
          { key: "net", name: "Líquido", color: "chart-good" },
        ]}
        kind="bar-h"
        allowedKinds={["bar-h", "bar-v"]}
        valueFormatter={brl}
        emptyMessage="Nenhum analista com horas no período"
      />

      <Heading title="Detalhamento" hint="Quanto cada analista recebe de cada cliente, antes e depois do imposto" />
      <InsightTable
        title="Por analista"
        rows={finance.analysts}
        initialSort={{ key: "gross", direction: "desc" }}
        columns={[
          { key: "name", label: "Analista" },
          {
            key: "taxRate",
            label: "Alíquota",
            format: (r) => (r.taxRate == null ? "—" : percent(r.taxRate)),
            sortValue: (r) => r.taxRate ?? -1,
          },
          {
            key: "hoursNormal",
            label: "Horas",
            format: (r) => hoursLabel(r.hoursNormal + r.hoursExcess),
            sortValue: (r) => r.hoursNormal + r.hoursExcess,
          },
          { key: "gross", label: "Bruto", format: (r) => brl(r.gross) },
          { key: "tax", label: "Imposto", format: (r) => brl(r.tax) },
          { key: "net", label: "Líquido", format: (r) => brl(r.net) },
        ]}
      />
      <InsightTable
        title="Por analista e cliente"
        rows={finance.analystClients}
        initialSort={{ key: "gross", direction: "desc" }}
        columns={[
          { key: "analystName", label: "Analista" },
          { key: "clientName", label: "Cliente" },
          { key: "hours", label: "Horas", format: (r) => hoursLabel(r.hours) },
          { key: "gross", label: "Bruto", format: (r) => brl(r.gross) },
          { key: "tax", label: "Imposto", format: (r) => brl(r.tax) },
          { key: "net", label: "Líquido", format: (r) => brl(r.net) },
        ]}
      />
      <InsightTable
        title="Resultado por cliente"
        rows={finance.clients}
        initialSort={{ key: "margin", direction: "desc" }}
        columns={[
          { key: "name", label: "Cliente" },
          {
            key: "revenue",
            label: "Receita",
            format: (r) => (r.revenue > 0 ? brl(r.revenue) : "Sem receita cadastrada"),
          },
          { key: "cost", label: "Custo", format: (r) => brl(r.cost) },
          { key: "expenses", label: "Despesas", format: (r) => brl(r.expenses) },
          {
            key: "margin",
            label: "Margem",
            format: (r) => (r.revenue > 0 ? brl(r.margin) : "—"),
            sortValue: (r) => (r.revenue > 0 ? r.margin : -1e15),
          },
          { key: "roi", label: "ROI", format: (r) => percent(r.roi), sortValue: (r) => r.roi ?? -1e15 },
        ]}
      />
    </View>
  )
}
