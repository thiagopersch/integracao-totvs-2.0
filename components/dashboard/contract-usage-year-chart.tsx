"use client"

import { useEffect, useMemo, useState } from "react"
import ToggleButton from "@mui/material/ToggleButton"
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup"
import { getClientYearlyUsage, getDashboardUsageOptions, type DashboardUsageOptions } from "@/actions/dashboard"
import { ChartCard } from "@/components/shared/charts/chart-card"
import type { ChartKind, ChartSeries } from "@/components/shared/charts/chart-types"
import { Combobox } from "@/components/ui/combobox"
import { Field, FieldLabel } from "@/components/ui/field"
import { formatNumber } from "@/utils/format"
import type { YearlyUsageRow } from "@/services/dashboard-client-usage.service"

const PERCENT_SERIES: ChartSeries[] = [{ key: "percentual", name: "% do contrato consumido", color: "var(--chart-2)" }]
const HOURS_SERIES: ChartSeries[] = [
  { key: "contrato", name: "Horas do contrato (fixas + excedentes)", color: "var(--chart-1)" },
  { key: "horas", name: "Horas de demandas", color: "var(--chart-2)" },
]

let optionsPromise: Promise<DashboardUsageOptions> | null = null
/** Shared by the dashboard's per-client pickers — one request per page load. */
export function loadOptions() {
  optionsPromise ??= getDashboardUsageOptions().catch((e) => {
    optionsPromise = null
    throw e
  })
  return optionsPromise
}

/**
 * Month-by-month consumption of ONE client's contract in a year (the period's month is ignored):
 * demand hours ÷ (contract fixed hours + extra hours). `withAnalyst` adds an analyst picker and
 * counts only that analyst's demands (Analistas tab).
 */
export function ContractUsageYearChart({ year, withAnalyst = false }: { year: number; withAnalyst?: boolean }) {
  const [options, setOptions] = useState<DashboardUsageOptions | null>(null)
  const [clientId, setClientId] = useState("")
  const [analystId, setAnalystId] = useState("")
  const [rows, setRows] = useState<YearlyUsageRow[] | null>(null)
  const [loadedKey, setLoadedKey] = useState("")
  const [kind, setKind] = useState<ChartKind>("bar-v")
  const [measure, setMeasure] = useState<"percent" | "hours">("percent")

  useEffect(() => {
    let alive = true
    loadOptions()
      .then((o) => {
        if (!alive) return
        setOptions(o)
        setClientId((current) => current || o.clients[0]?.id || "")
        if (withAnalyst) setAnalystId((current) => current || o.analysts[0]?.id || "")
      })
      .catch(() => alive && setOptions({ clients: [], analysts: [] }))
    return () => {
      alive = false
    }
  }, [withAnalyst])

  const key = `${clientId}|${year}|${withAnalyst ? analystId : ""}`
  useEffect(() => {
    if (!clientId || (withAnalyst && !analystId)) return
    let alive = true
    getClientYearlyUsage({ clientId, year, analystId: withAnalyst ? analystId : null })
      .then((data) => {
        if (!alive) return
        setRows(data)
        setLoadedKey(`${clientId}|${year}|${withAnalyst ? analystId : ""}`)
      })
      .catch(() => alive && setRows([]))
    return () => {
      alive = false
    }
  }, [clientId, analystId, year, withAnalyst])

  const totals = useMemo(() => {
    const horas = (rows ?? []).reduce((s, r) => s + r.horas, 0)
    const contrato = (rows ?? []).reduce((s, r) => s + r.contrato, 0)
    return { horas, contrato, pct: contrato > 0 ? (horas / contrato) * 100 : 0 }
  }, [rows])

  const clientName = options?.clients.find((c) => c.id === clientId)?.name ?? "cliente"
  const analystName = options?.analysts.find((a) => a.id === analystId)?.name
  const title = `Consumo do contrato em ${year} — ${clientName}${withAnalyst && analystName ? ` · ${analystName}` : ""} (${formatNumber(Math.round(totals.horas * 10) / 10)}h de ${formatNumber(Math.round(totals.contrato * 10) / 10)}h · ${totals.pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%)`

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <Field className="w-full sm:w-72">
          <FieldLabel>Cliente</FieldLabel>
          <Combobox items={(options?.clients ?? []).map((c) => ({ value: c.id, label: c.name }))} value={clientId} onValueChange={setClientId} placeholder="Selecione o cliente" disabled={!options} />
        </Field>
        {withAnalyst && (
          <Field className="w-full sm:w-72">
            <FieldLabel>Analista</FieldLabel>
            <Combobox items={(options?.analysts ?? []).map((a) => ({ value: a.id, label: a.name }))} value={analystId} onValueChange={setAnalystId} placeholder="Selecione o analista" disabled={!options} />
          </Field>
        )}
        <ToggleButtonGroup exclusive size="small" value={measure} onChange={(_e, v) => v && setMeasure(v)} aria-label="Medida do gráfico">
          <ToggleButton value="percent">Percentual</ToggleButton>
          <ToggleButton value="hours">Horas</ToggleButton>
        </ToggleButtonGroup>
      </div>
      <ChartCard
        pending={!rows || loadedKey !== key}
        title={title}
        data={rows ?? []}
        nameKey="month"
        series={measure === "percent" ? PERCENT_SERIES : HOURS_SERIES}
        kind={kind}
        onKindChange={setKind}
        allowedKinds={["bar-v", "line", "bar-h"]}
        emptyMessage={options && options.clients.length === 0 ? "Nenhum cliente disponível" : "Sem dados para o ano"}
        height={300}
        valueFormatter={(v) => (measure === "percent" ? `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : `${formatNumber(v)}h`)}
      />
    </div>
  )
}
