"use client"

import { branchTooltip } from "@/components/dashboard/client-tooltip"
import { useEffect, useState } from "react"
import { getClientsInsights } from "@/actions/dashboard-insights"
import type { ChartSeries } from "@/components/shared/charts/chart-types"
import { formatNumber } from "@/utils/format"
import { InsightChart, ChartGrid, SectionTitle, InsightsError } from "./insight-parts"

type Data = Awaited<ReturnType<typeof getClientsInsights>>
const VALUE: ChartSeries[] = [{ key: "value", name: "Quantidade", color: "var(--chart-2)" }]

/** Clients, TBCs and backup filters: growth, distribution and backup health. Not period-based (current state). */
export function ClientsInsights() {
  const [state, setState] = useState<{ data?: Data; failed?: boolean }>({})
  useEffect(() => {
    let alive = true
    getClientsInsights()
      .then((data) => alive && setState({ data }))
      .catch(() => alive && setState({ failed: true }))
    return () => {
      alive = false
    }
  }, [])

  if (state.failed) return <InsightsError />
  const data = state.data
  const loading = !data

  return (
    <div className="space-y-4">
      <SectionTitle hint="Situação atual dos cadastros dos clientes que você acessa">Clientes, TBCs e filtros</SectionTitle>
      <ChartGrid cols={3}>
        <InsightChart pending={loading} title="Clientes novos por mês (12 meses)" data={data?.newClientsByMonth ?? []} nameKey="month" series={VALUE} defaultKind="bar-v" allowedKinds={["bar-v", "line"]} area emptyMessage="Nenhum cliente cadastrado" valueFormatter={formatNumber} />
        <InsightChart pending={loading} title="TBCs ativos por cliente" data={data?.tbcsByClient ?? []} tooltipDetails={branchTooltip(data?.tbcsByClient ?? [])} nameKey="name" series={VALUE} defaultKind="bar-h" colorKey="color" emptyMessage="Nenhum TBC ativo" valueFormatter={formatNumber} />
        <InsightChart pending={loading} title="TBCs com e sem licença" data={data?.tbcLicense ?? []} nameKey="name" series={VALUE} defaultKind="donut" colorByIndex emptyMessage="Nenhum TBC ativo" valueFormatter={formatNumber} />
        <InsightChart pending={loading} title="Filtros por resultado do último backup" data={data?.filtersLastBackup ?? []} nameKey="name" series={VALUE} defaultKind="donut" colorByIndex emptyMessage="Nenhum filtro ativo" valueFormatter={formatNumber} />
        <InsightChart pending={loading} title="Filtros por agendamento" data={data?.filtersBySchedule ?? []} nameKey="name" series={VALUE} defaultKind="bar-h" emptyMessage="Nenhum filtro ativo" valueFormatter={formatNumber} />
      </ChartGrid>
    </div>
  )
}
