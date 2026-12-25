"use client"

import { SectionTabs } from "@/components/shared/section-tabs"
import { ClientBadge, branchTooltip } from "@/components/dashboard/client-tooltip"
import { useMemo } from "react"
import Link from "next/link"
import { getFinanceInsights } from "@/actions/dashboard-insights"
import type { Period } from "@/lib/period"
import type { ChartSeries } from "@/components/shared/charts/chart-types"
import { InsightChart, ChartGrid, KpiCard, KpiGrid, SectionTitle, InsightsError } from "./insight-parts"
import { InsightTable } from "./insight-table"
import { useInsights } from "./use-insights"
import { brl, brlCompact, hoursLabel, percent } from "./format"

const MONEY_SERIES: ChartSeries[] = [
  { key: "revenue", name: "Receita", color: "var(--chart-good)", fixedColor: true },
  { key: "cost", name: "Custo de analistas", color: "var(--chart-2)", fixedColor: true },
  { key: "expenses", name: "Despesas", color: "var(--chart-warning)", fixedColor: true },
]
const PAY_SERIES: ChartSeries[] = [
  { key: "net", name: "Líquido do analista", color: "var(--chart-good)", fixedColor: true },
  { key: "tax", name: "Imposto", color: "var(--chart-serious)", fixedColor: true },
]
const ANALYST_SERIES: ChartSeries[] = [
  { key: "gross", name: "Bruto", color: "var(--chart-2)", fixedColor: true },
  { key: "tax", name: "Imposto", color: "var(--chart-serious)", fixedColor: true },
  { key: "net", name: "Líquido", color: "var(--chart-good)", fixedColor: true },
]
const NET_SERIES: ChartSeries[] = [{ key: "net", name: "Líquido a receber", color: "var(--chart-good)" }]
const ROI_SERIES: ChartSeries[] = [{ key: "roi", name: "ROI (%)", color: "var(--chart-2)" }]
const VALUE_SERIES: ChartSeries[] = [{ key: "value", name: "Valor", color: "var(--chart-2)" }]

export function FinanceTab({ period, periodLabel }: { period: Period | null; periodLabel: string }) {
  const { data, loading, failed } = useInsights(getFinanceInsights, period)

  const netByClient = useMemo(() => {
    if (!data) return []
    const byClient = new Map<string, { clientId: string; name: string; color: string; net: number; gross: number; tax: number }>()
    for (const row of data.analystClients) {
      const entry = byClient.get(row.clientId) ?? { clientId: row.clientId, name: row.clientName, color: row.clientColor, net: 0, gross: 0, tax: 0 }
      entry.net += row.net
      entry.gross += row.gross
      entry.tax += row.tax
      byClient.set(row.clientId, entry)
    }
    return [...byClient.values()].sort((a, b) => b.net - a.net).map((c) => ({ ...c, net: Math.round(c.net * 100) / 100 }))
  }, [data])

  // Chart rows hold only strings/numbers (a null ROI or tax rate would not be a valid datum).
  const clientsChart = useMemo(
    () => (data?.clients ?? []).map((c) => ({ clientId: c.clientId, name: c.name, color: c.color, revenue: c.revenue, cost: c.cost, expenses: c.expenses, margin: c.margin })),
    [data]
  )
  const analystsChart = useMemo(() => (data?.analysts ?? []).map((a) => ({ name: a.name, gross: a.gross, tax: a.tax, net: a.net })), [data])

  if (failed) return <InsightsError />
  const hoursOf = (row: { clientId: string }) => data?.clientBranches[row.clientId] ?? []
  const roiChart = (data?.clients ?? []).filter((c) => c.roi != null).map((c) => ({ clientId: c.clientId, name: c.name, roi: c.roi ?? 0 }))
  const kpis = data?.kpis
  const money = (v: number) => brlCompact(v)
  const noRevenue = !!kpis && !kpis.hasRevenue
  const missingHint =
    kpis && kpis.hasRevenue && kpis.clientsWithoutRevenue > 0
      ? `Inclui o custo de ${kpis.clientsWithoutRevenue} cliente(s) sem receita cadastrada`
      : null
  const contractLink = (clientId: string) => (
    <Link href={`/operations/contracts?client=${clientId}`} className="underline underline-offset-2">
      Sem receita cadastrada
    </Link>
  )

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        {periodLabel}. Valor/hora do analista é o que ele recebe (bruto); o imposto usa a alíquota de desconto cadastrada no analista. Receita vem do campo
        “Valor mensal” de cada contrato (a coluna “Custo (analistas)” dos contratos não é receita).
      </p>
      {noRevenue && (
        <p className="text-sm">
          Nenhum contrato do período tem valor mensal, então margem e ROI não são calculados.{" "}
          <Link href="/operations/contracts" className="underline underline-offset-2">
            Abrir contratos
          </Link>
        </p>
      )}

      <KpiGrid>
        <KpiCard pending={loading} title="Receita" value={kpis ? brl(kpis.revenue) : "—"} hint="Valor mensal dos contratos" />
        <KpiCard pending={loading} title="Custo de analistas" value={kpis ? brl(kpis.cost) : "—"} hint="Horas × valor/hora (bruto)" />
        <KpiCard pending={loading} title="Despesas" value={kpis ? brl(kpis.expenses) : "—"} hint="Cadastro de despesas" tone="warn" />
        <KpiCard
          pending={loading}
          title="Margem"
          value={!kpis ? "—" : noRevenue ? "Sem receita cadastrada" : brl(kpis.margin)}
          hint={noRevenue ? "Informe o valor mensal nos contratos" : (missingHint ?? "Receita − custo − despesas")}
          tone={!kpis || noRevenue ? "neutral" : kpis.margin >= 0 ? "good" : "bad"}
        />
        <KpiCard
          pending={loading}
          title="ROI"
          value={!kpis ? "—" : noRevenue ? "Sem receita cadastrada" : percent(kpis.roi)}
          hint={noRevenue ? "Informe o valor mensal nos contratos" : "Margem ÷ (custo + despesas)"}
          tone={kpis?.roi == null ? "neutral" : kpis.roi >= 0 ? "good" : "bad"}
        />
        <KpiCard pending={loading} title="Líquido aos analistas" value={kpis ? brl(kpis.netToAnalysts) : "—"} hint="Depois do imposto" tone="good" />
        <KpiCard pending={loading} title="Imposto retido" value={kpis ? brl(kpis.taxTotal) : "—"} hint="Alíquota de cada analista" />
        <KpiCard pending={loading} title="Analistas pagos" value={data ? data.analysts.length : "—"} hint="Com horas no período" />
      </KpiGrid>

      <SectionTabs
        keepMounted={false}
        sections={[
          {
            value: "result",
            label: "Resultado",
            content: (
              <div className="space-y-4">
                <SectionTitle hint="Evolução por mês no período selecionado">Resultado</SectionTitle>
                <ChartGrid>
                  <InsightChart
                    pending={loading}
                    title="Receita x custo x despesas por mês"
                    data={data?.monthly ?? []}
                    nameKey="label"
                    series={MONEY_SERIES}
                    defaultKind="bar-v"
                    allowedKinds={["bar-v", "line"]}
                    emptyMessage="Nenhum dado financeiro no período"
                    height={300}
                    decimal
                    valueFormatter={money}
                  />
                  <InsightChart
                    pending={loading}
                    title="Margem por mês"
                    data={noRevenue ? [] : (data?.monthly ?? [])}
                    nameKey="label"
                    series={[{ key: "margin", name: "Margem", color: "var(--chart-2)" }]}
                    defaultKind="line"
                    allowedKinds={["line", "bar-v"]}
                    emptyMessage={noRevenue ? "Sem receita cadastrada: não há margem a calcular" : "Nenhum dado financeiro no período"}
                    height={300}
                    decimal
                    area
                    valueFormatter={money}
                  />
                  <InsightChart
                    pending={loading}
                    title="Bruto do analista: imposto x líquido por mês"
                    data={data?.monthly ?? []}
                    nameKey="label"
                    series={PAY_SERIES}
                    defaultKind="bar-v"
                    allowedKinds={["bar-v", "line"]}
                    stacked
                    area
                    emptyMessage="Nenhum pagamento a analistas no período"
                    height={300}
                    decimal
                    valueFormatter={money}
                  />
                  <InsightChart
                    pending={loading}
                    title="Despesas por categoria"
                    data={data?.expensesByCategory ?? []}
                    nameKey="name"
                    series={VALUE_SERIES}
                    defaultKind="donut"
                    colorByIndex
                    emptyMessage="Nenhuma despesa no período"
                    height={300}
                    decimal
                    valueFormatter={money}
                  />
                </ChartGrid>
              </div>
            ),
          },
          {
            value: "clients",
            label: "Clientes",
            content: (
              <div className="space-y-4">
                <SectionTitle hint="Clientes com contrato, horas ou despesas no período">Clientes</SectionTitle>
                <ChartGrid>
                  <InsightChart
                    pending={loading}
                    title="Receita x custo x despesas por cliente"
                    data={clientsChart}
                    tooltipDetails={branchTooltip(clientsChart, hoursOf)}
                    nameKey="name"
                    series={MONEY_SERIES}
                    defaultKind="bar-h"
                    allowedKinds={["bar-h", "bar-v"]}
                    emptyMessage="Nenhum cliente com contrato ou horas no período"
                    height={320}
                    decimal
                    valueFormatter={money}
                  />
                  <InsightChart
                    pending={loading}
                    title="ROI por cliente (%)"
                    data={roiChart}
                    tooltipDetails={branchTooltip(roiChart, hoursOf)}
                    nameKey="name"
                    series={ROI_SERIES}
                    defaultKind="bar-h"
                    allowedKinds={["bar-h", "bar-v"]}
                    signed
                    emptyMessage="Nenhum cliente com receita cadastrada e gastos no período"
                    height={320}
                    decimal
                    valueFormatter={(v) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`}
                  />
                  <InsightChart
                    pending={loading}
                    title="O que os analistas recebem por cliente (líquido)"
                    data={netByClient}
                    tooltipDetails={branchTooltip(netByClient, hoursOf)}
                    nameKey="name"
                    series={NET_SERIES}
                    defaultKind="bar-h"
                    colorKey="color"
                    emptyMessage="Nenhuma hora lançada no período"
                    height={320}
                    decimal
                    valueFormatter={money}
                  />
                  <InsightChart
                    pending={loading}
                    title="Bruto, imposto e líquido por analista"
                    data={analystsChart}
                    nameKey="name"
                    series={ANALYST_SERIES}
                    defaultKind="bar-h"
                    allowedKinds={["bar-h", "bar-v"]}
                    emptyMessage="Nenhum analista com horas no período"
                    height={320}
                    decimal
                    valueFormatter={money}
                  />
                </ChartGrid>
              </div>
            ),
          },
          {
            value: "detail",
            label: "Detalhamento",
            content: (
              <div className="space-y-4">
                <SectionTitle hint="Quanto cada analista recebe de cada cliente, antes e depois do imposto">Detalhamento</SectionTitle>
                <ChartGrid>
                  <InsightTable
                    pending={loading}
                    title="Por analista"
                    rows={data?.analysts ?? []}
                    initialSort={{ key: "gross", direction: "desc" }}
                    columns={[
                      { key: "name", label: "Analista" },
                      { key: "taxRate", label: "Alíquota", numeric: true, render: (r) => (r.taxRate == null ? "—" : percent(r.taxRate)), sortValue: (r) => r.taxRate ?? -1 },
                      { key: "hoursNormal", label: "Horas", numeric: true, render: (r) => hoursLabel(r.hoursNormal + r.hoursExcess), sortValue: (r) => r.hoursNormal + r.hoursExcess },
                      { key: "gross", label: "Bruto", numeric: true, render: (r) => brl(r.gross) },
                      { key: "tax", label: "Imposto", numeric: true, render: (r) => brl(r.tax) },
                      { key: "net", label: "Líquido", numeric: true, render: (r) => brl(r.net) },
                    ]}
                  />
                  <InsightTable
                    pending={loading}
                    title="Por analista e cliente"
                    rows={data?.analystClients ?? []}
                    initialSort={{ key: "gross", direction: "desc" }}
                    columns={[
                      { key: "analystName", label: "Analista" },
                      {
                        key: "clientName",
                        label: "Cliente",
                        render: (r) => (
                          <ClientBadge
                            clientId={r.clientId}
                            name={r.clientName}
                            color={r.clientColor}
                            metrics={[["Analista", r.analystName], ["Horas", hoursLabel(r.hours)], ["Líquido", brl(r.net)]]}
                            usage={data?.pairBranches[`${r.analystId}|${r.clientId}`] ?? []}
                          />
                        ),
                      },
                      { key: "hours", label: "Horas", numeric: true, render: (r) => hoursLabel(r.hours) },
                      { key: "gross", label: "Bruto", numeric: true, render: (r) => brl(r.gross) },
                      { key: "tax", label: "Imposto", numeric: true, render: (r) => brl(r.tax) },
                      { key: "net", label: "Líquido", numeric: true, render: (r) => brl(r.net) },
                    ]}
                  />
                </ChartGrid>
                <InsightTable
                  pending={loading}
                  title="Resultado por cliente"
                  rows={data?.clients ?? []}
                  initialSort={{ key: "margin", direction: "desc" }}
                  columns={[
                    {
                      key: "name",
                      label: "Cliente",
                      render: (r) => (
                        <ClientBadge
                          clientId={r.clientId}
                          name={r.name}
                          color={r.color}
                          metrics={[["Receita", brl(r.revenue)], ["Custo", brl(r.cost)], ["Despesas", brl(r.expenses)], ["Margem", r.revenue > 0 ? brl(r.margin) : "—"], ["ROI", percent(r.roi)]]}
                          usage={hoursOf(r)}
                        />
                      ),
                    },
                    { key: "revenue", label: "Receita", numeric: true, render: (r) => (r.revenue > 0 ? brl(r.revenue) : contractLink(r.clientId)) },
                    { key: "cost", label: "Custo", numeric: true, render: (r) => brl(r.cost) },
                    { key: "expenses", label: "Despesas", numeric: true, render: (r) => brl(r.expenses) },
                    { key: "margin", label: "Margem", numeric: true, render: (r) => (r.revenue > 0 ? brl(r.margin) : "—"), sortValue: (r) => (r.revenue > 0 ? r.margin : -Infinity) },
                    { key: "roi", label: "ROI", numeric: true, render: (r) => percent(r.roi), sortValue: (r) => r.roi ?? -Infinity },
                  ]}
                />
              </div>
            ),
          },
        ]}
      />
    </div>
  )
}
