"use client"

import { ClientBranches } from "@/components/dashboard/client-tooltip"
import { ColorBadge } from "@/components/shared/color-badge"
import { useEffect, useMemo, useState } from "react"
import ToggleButton from "@mui/material/ToggleButton"
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup"
import { branchesOfClient } from "@/lib/branches"
import { getClientYearlyUsage, type DashboardUsageOptions } from "@/actions/dashboard"
import { loadOptions } from "@/components/dashboard/dashboard-options"
import { ChartCard } from "@/components/shared/charts/chart-card"
import type { ChartKind, ChartSeries } from "@/components/shared/charts/chart-types"
import { ClientSelect } from "@/components/shared/client-select"
import { Combobox } from "@/components/ui/combobox"
import { Field, FieldLabel } from "@/components/ui/field"
import { formatNumber } from "@/utils/format"
import type { ClientMonthUsage, YearlyUsageRow } from "@/services/dashboard-client-usage.service"

const PERCENT_SERIES: ChartSeries[] = [{ key: "percentual", name: "% do contrato consumido", color: "var(--chart-2)" }]
const HOURS_SERIES: ChartSeries[] = [
  { key: "contrato", name: "Horas do contrato (fixas + excedentes)", color: "var(--chart-1)" },
  { key: "horas", name: "Horas de demandas", color: "var(--chart-2)" },
]

const ALL = "all"

/** The tooltip follows the pointer and can't be scrolled, so very long months are summarized. */
const TOOLTIP_CLIENTS = 10

const decimal = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 2 })
/** One decimal, like the chart's own values. */
const percentage = (value: number) => `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`

/** Tooltip detail of a month: each client's consumption and the analysts who logged its hours. */
function MonthBreakdown({ clients }: { clients: ClientMonthUsage[] }) {
  if (clients.length === 0) return <p className="border-t px-3 py-2 text-xs text-muted-foreground">Sem demandas nem contrato no mês.</p>
  const hidden = clients.length - TOOLTIP_CLIENTS
  return (
    <div className="space-y-2 border-t px-3 py-2 text-xs">
      {clients.slice(0, TOOLTIP_CLIENTS).map((c) => (
        <div key={c.client}>
          <p className="flex items-center gap-2 font-medium">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: c.color }} />
            <span className="truncate">{c.client}</span>
            <span className="ml-auto shrink-0 pl-3 tabular-nums">
              {c.contrato > 0 ? `${decimal(c.horas)}h de ${decimal(c.contrato)}h · ${percentage(c.percentual)}` : `${decimal(c.horas)}h · sem contrato`}
            </span>
          </p>
          <ClientBranches clientId={c.clientId} usage={c.branches} hideIdle className="py-1 pl-4" />
          {c.analysts.map((a) => (
            <p key={a.name} className="flex gap-2 pl-4 text-muted-foreground">
              <span className="truncate">{a.name}</span>
              <span className="ml-auto shrink-0 pl-3 tabular-nums">{decimal(a.horas)}h</span>
            </p>
          ))}
        </div>
      ))}
      {hidden > 0 && <p className="text-muted-foreground">e mais {hidden} cliente(s)</p>}
    </div>
  )
}

/**
 * Month-by-month contract consumption in a year (the period's month is ignored): demand hours ÷
 * (contract fixed hours + extra hours). The client picker defaults to "Todos"; `withAnalyst`
 * (Analistas tab) adds an analyst picker. The tooltip lists the month's clients and analysts.
 */
export function ContractUsageYearChart({ year, withAnalyst = false }: { year: number; withAnalyst?: boolean }) {
  const [options, setOptions] = useState<DashboardUsageOptions | null>(null)
  const [clientId, setClientId] = useState(ALL)
  const [analystId, setAnalystId] = useState(ALL)
  // Filial of the chosen client ("" = all); it is dropped whenever the client changes.
  const [branchId, setBranchId] = useState("")
  const branches = clientId === ALL ? [] : branchesOfClient(options?.branches ?? [], clientId)
  const [rows, setRows] = useState<YearlyUsageRow[] | null>(null)
  const [loadedKey, setLoadedKey] = useState("")
  const [kind, setKind] = useState<ChartKind>("bar-v")
  const [measure, setMeasure] = useState<"percent" | "hours">("percent")

  useEffect(() => {
    let alive = true
    loadOptions()
      .then((o) => alive && setOptions(o))
      .catch(() => alive && setOptions({ clients: [], analysts: [], branches: [] }))
    return () => {
      alive = false
    }
  }, [])

  const key = `${clientId}|${year}|${withAnalyst ? analystId : ""}|${branchId}`
  useEffect(() => {
    let alive = true
    getClientYearlyUsage({ clientId, year, analystId: withAnalyst && analystId !== ALL ? analystId : null, branchId: branchId || null })
      .then((data) => {
        if (!alive) return
        setRows(data)
        setLoadedKey(`${clientId}|${year}|${withAnalyst ? analystId : ""}|${branchId}`)
      })
      .catch(() => alive && setRows([]))
    return () => {
      alive = false
    }
  }, [clientId, analystId, year, withAnalyst, branchId])

  const totals = useMemo(() => {
    const horas = (rows ?? []).reduce((s, r) => s + r.horas, 0)
    const contrato = (rows ?? []).reduce((s, r) => s + r.contrato, 0)
    return { horas, contrato, pct: contrato > 0 ? (horas / contrato) * 100 : 0 }
  }, [rows])

  const chartRows = useMemo(() => (rows ?? []).map((r) => ({ month: r.month, horas: r.horas, contrato: r.contrato, percentual: r.percentual })), [rows])

  const clientName = clientId === ALL ? "Todos os clientes" : (options?.clients.find((c) => c.id === clientId)?.name ?? "cliente")
  const branch = branches.find((b) => b.id === branchId)
  const analystName = analystId === ALL ? "Todos os analistas" : options?.analysts.find((a) => a.id === analystId)?.name
  const analystItems = [{ value: ALL, label: "Todos os analistas" }, ...(options?.analysts ?? []).map((a) => ({ value: a.id, label: a.name }))]
  const titleStart = `Consumo do contrato em ${year} — ${clientName}`
  const titleEnd = `${withAnalyst && analystName ? ` · ${analystName}` : ""} (${formatNumber(Math.round(totals.horas * 10) / 10)}h de ${formatNumber(Math.round(totals.contrato * 10) / 10)}h · ${totals.pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%)`
  const title = branch ? (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {titleStart} <ColorBadge label={branch.name} color={branch.color} /> {titleEnd.trim()}
    </span>
  ) : (
    `${titleStart}${titleEnd}`
  )

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <Field className="w-full md:w-72">
          <FieldLabel>Cliente</FieldLabel>
          {/* Clearing the field goes back to "Todos" where that option exists. */}
          <ClientSelect searchable clients={options?.clients ?? []} value={clientId === ALL ? "" : clientId} onValueChange={(v) => { setClientId(v || ALL); setBranchId("") }} emptyLabel="Todos os clientes" disabled={!options} />
        </Field>
        {branches.length > 0 && (
          <Field className="w-full md:w-56">
            <FieldLabel>Filial</FieldLabel>
            <Combobox
              items={[{ value: ALL, label: "Todas as filiais" }, ...branches.map((b) => ({ value: b.id, label: b.name, color: b.color }))]}
              value={branchId || ALL}
              onValueChange={(v) => setBranchId(v === ALL ? "" : v)}
              placeholder="Todas as filiais"
            />
          </Field>
        )}
        {withAnalyst && (
          <Field className="w-full md:w-72">
            <FieldLabel>Analista</FieldLabel>
            <Combobox items={analystItems} value={analystId} onValueChange={(v) => setAnalystId(v || ALL)} placeholder="Selecione o analista" disabled={!options} />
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
        data={chartRows}
        tooltipDetails={(index) => <MonthBreakdown clients={rows?.[index]?.breakdown ?? []} />}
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
