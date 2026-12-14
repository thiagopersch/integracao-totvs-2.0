"use client"

import { ClientBranches, useDashboardBranches } from "@/components/dashboard/client-tooltip"
import type { ClientBranchUsage } from "@/lib/client-branch-split"
import { useMemo } from "react"
import { getDemandsInsights } from "@/actions/dashboard-insights"
import type { Period } from "@/lib/period"
import type { ChartSeries } from "@/components/shared/charts/chart-types"
import { USAGE_LEVEL_COLORS, USAGE_LEVEL_LABELS, type UsageLevel } from "@/lib/contract-usage"
import { formatNumber } from "@/utils/format"
import { InsightChart, ChartGrid, SectionTitle, InsightsError } from "./insight-parts"
import { useInsights } from "./use-insights"
import { hoursLabel } from "./format"

const HOURS: ChartSeries[] = [{ key: "value", name: "Horas", color: "var(--chart-2)" }]

/** Branches of each client with hours in the hovered month (clients without branches are left out). */
function MonthBranches({ usage, series }: { usage: ClientBranchUsage; series: ChartSeries[] }) {
  const branches = useDashboardBranches()
  const clients = series.filter((s) => usage[s.key]?.some((u) => u.minutes > 0) && branches.some((b) => b.clientId === s.key))
  if (clients.length === 0) return null
  return (
    <div className="space-y-2 border-t px-3 py-2">
      {clients.map((s) => (
        <div key={s.key} className="space-y-1">
          <p className="text-xs font-medium">{s.name}</p>
          <ClientBranches clientId={s.key} usage={usage[s.key]} hideIdle className="pl-2" />
        </div>
      ))}
    </div>
  )
}

/** Demand volume and hours over the months, backlog and where the hours go (type/tag/client). */
export function DemandsInsights({ period, contractLevels }: { period: Period | null; contractLevels: UsageLevel[] }) {
  const { data, loading, failed } = useInsights(getDemandsInsights, period)

  const clientSeries = useMemo<ChartSeries[]>(() => (data?.clientSeries ?? []).map((s) => ({ key: s.key, name: s.name, color: s.color, fixedColor: true })), [data])
  const levels = useMemo(() => {
    const counts = new Map<UsageLevel, number>()
    for (const level of contractLevels) counts.set(level, (counts.get(level) ?? 0) + 1)
    return [...counts].map(([level, value]) => ({ name: USAGE_LEVEL_LABELS[level], value, color: USAGE_LEVEL_COLORS[level] }))
  }, [contractLevels])

  if (failed) return <InsightsError />

  return (
    <div className="space-y-4">
      <SectionTitle hint={period ? "Meses do ano selecionado" : "Últimos 12 meses"}>Volume e horas</SectionTitle>
      <ChartGrid>
        <InsightChart pending={loading} title="Demandas por mês" data={data?.monthly ?? []} nameKey="month" series={[{ key: "demandas", name: "Demandas", color: "var(--chart-2)" }]} defaultKind="bar-v" allowedKinds={["bar-v", "line"]} area emptyMessage="Nenhuma demanda no período" height={300} valueFormatter={formatNumber} />
        <InsightChart pending={loading} title="Horas lançadas por mês" data={data?.monthly ?? []} nameKey="month" series={[{ key: "horas", name: "Horas", color: "var(--chart-6)" }]} defaultKind="line" allowedKinds={["line", "bar-v"]} area emptyMessage="Nenhuma hora lançada" height={300} decimal valueFormatter={hoursLabel} />
        <InsightChart pending={loading} title="Horas por cliente por mês" data={data?.hoursByClientMonthly ?? []} tooltipDetails={(index) => <MonthBranches usage={data?.branchUsageByMonth[index] ?? {}} series={clientSeries} />} nameKey="month" series={clientSeries} defaultKind="bar-v" allowedKinds={["bar-v", "line"]} stacked area emptyMessage="Nenhuma hora lançada" height={320} decimal valueFormatter={hoursLabel} />
        <InsightChart pending={loading} title="Horas extras compradas por mês" data={data?.extraHoursMonthly ?? []} nameKey="month" series={[{ key: "horas", name: "Horas extras", color: "var(--chart-warning)" }]} defaultKind="bar-v" allowedKinds={["bar-v", "line"]} emptyMessage="Nenhuma hora extra" height={320} decimal valueFormatter={hoursLabel} />
      </ChartGrid>

      <SectionTitle hint="Onde as horas são gastas e o que está em aberto">Distribuição e backlog</SectionTitle>
      <ChartGrid cols={3}>
        <InsightChart pending={loading} title="Backlog aberto por prioridade" data={data?.backlogByPriority ?? []} nameKey="name" series={[{ key: "value", name: "Demandas", color: "var(--chart-2)" }]} defaultKind="bar-v" colorKey="color" emptyMessage="Nenhuma demanda em aberto" valueFormatter={formatNumber} />
        <InsightChart pending={loading} title="Horas por tipo de demanda" data={data?.hoursByType ?? []} nameKey="name" series={HOURS} defaultKind="bar-h" colorKey="color" emptyMessage="Nenhuma hora lançada" decimal valueFormatter={hoursLabel} />
        <InsightChart pending={loading} title="Horas por tag" data={data?.hoursByTag ?? []} nameKey="name" series={HOURS} defaultKind="bar-h" colorKey="color" emptyMessage="Nenhuma demanda com tags" decimal valueFormatter={hoursLabel} />
        <InsightChart title="Contratos por nível de consumo" data={levels} nameKey="name" series={[{ key: "value", name: "Contratos", color: "var(--chart-2)" }]} defaultKind="donut" colorKey="color" emptyMessage="Nenhum contrato vigente" valueFormatter={formatNumber} />
      </ChartGrid>
    </div>
  )
}
