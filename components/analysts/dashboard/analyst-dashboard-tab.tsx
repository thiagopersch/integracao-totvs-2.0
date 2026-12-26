"use client"

import { ClientBadge, branchTooltip } from "@/components/dashboard/client-tooltip"
import { ChartCard } from "@/components/shared/charts/chart-card"
import type { ChartSeries } from "@/components/shared/charts/chart-types"
import { ColorBadge } from "@/components/shared/color-badge"
import { UserAvatar } from "@/components/projects/workspace/task-card-bits"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { cn } from "@/lib/utils"
import { formatCurrency, formatNumber } from "@/utils/format"
import type { AnalystUsageRow } from "@/services/analyst-dashboard.service"
import { formatHours } from "@/lib/contract-usage"

const HOURS_SERIES: ChartSeries[] = [
  { key: "normal", name: "Horas normais", color: "var(--chart-1)" },
  { key: "excedente", name: "Horas excedentes", color: "var(--chart-critical)", fixedColor: true },
]
const VALUE_SERIES: ChartSeries[] = [
  { key: "valorNormal", name: "Valor normal (R$)", color: "var(--chart-2)" },
  { key: "valorExcedente", name: "Valor excedente (R$)", color: "var(--chart-critical)", fixedColor: true },
]


type ContractValues = AnalystUsageRow["totals"]

/** The values of a contract, in display order; the total is highlighted apart from them. */
const VALUE_COLUMNS: { key: keyof ContractValues; label: string; format: (value: number) => string; excess?: boolean }[] = [
  { key: "hoursNormal", label: "Horas normais", format: formatHours },
  { key: "hoursExcess", label: "Horas excedentes", format: formatHours, excess: true },
  { key: "valueNormal", label: "Valor normal", format: formatCurrency },
  { key: "valueExcess", label: "Valor excedente", format: formatCurrency, excess: true },
]

/** An excess stands out only when there is one. */
const excessClass = (value: number) => (value > 0 ? "font-medium text-(--chart-critical)" : "text-muted-foreground")

/** Values per contract and their total: a table where it fits, one card per contract on narrow screens. */
function ContractValuesSummary({ contracts, totals }: Pick<AnalystUsageRow, "contracts" | "totals">) {
  const rows = [
    ...contracts.map((c) => ({
      id: c.contractId,
      label: (
        <ClientBadge
          solid={false}
          clientId={c.clientId}
          name={c.clientName}
          color={c.clientColor}
          metrics={[["Horas normais", formatHours(c.hoursNormal)], ["Horas excedentes", formatHours(c.hoursExcess)], ["Total", formatCurrency(c.valueTotal)]]}
          usage={c.branches}
        />
      ),
      values: c as ContractValues,
      isTotal: false,
    })),
    { id: "total", label: <span className="font-semibold">Total</span>, values: totals, isTotal: true },
  ]

  return (
    <div className="@container">
      <div className="hidden overflow-x-auto rounded-lg border @2xl:block">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3 text-left font-medium">Contrato</th>
              {VALUE_COLUMNS.map((column) => (
                <th key={column.key} className="px-4 py-3 text-right font-medium">
                  {column.label}
                </th>
              ))}
              <th className="px-4 py-3 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className={cn("border-t", row.isTotal && "bg-muted/50 font-medium")}>
                <td className="px-4 py-3">{row.label}</td>
                {VALUE_COLUMNS.map((column) => (
                  <td
                    key={column.key}
                    className={cn("whitespace-nowrap px-4 py-3 text-right tabular-nums", column.excess && excessClass(row.values[column.key]))}
                  >
                    {column.format(row.values[column.key])}
                  </td>
                ))}
                <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">{formatCurrency(row.values.valueTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="space-y-3 @2xl:hidden">
        {rows.map((row) => (
          <li key={row.id} className={cn("rounded-lg border p-4", row.isTotal && "bg-muted/50")}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              {row.label}
              <span className="whitespace-nowrap text-base font-semibold tabular-nums">{formatCurrency(row.values.valueTotal)}</span>
            </div>
            <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-3 border-t pt-3 md:grid-cols-2">
              {VALUE_COLUMNS.map((column) => (
                <div key={column.key}>
                  <dt className="text-xs text-muted-foreground">{column.label}</dt>
                  <dd className={cn("mt-0.5 tabular-nums", column.excess && excessClass(row.values[column.key]))}>
                    {column.format(row.values[column.key])}
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </div>
  )
}

interface AnalystDashboardTabProps {
  data: AnalystUsageRow[]
  periodLabel: string
  pending?: boolean
}

export function AnalystDashboardTab({ data, periodLabel, pending }: AnalystDashboardTabProps) {
  if (data.length === 0) {
    return <p className="text-sm text-muted-foreground">Nenhum contrato com analistas vinculados no período.</p>
  }

  return (
    <Accordion multiple className="space-y-3">
      {data.map((analyst) => {
        const hoursByContract = analyst.contracts.map((c) => ({
          name: c.clientName,
          normal: c.hoursNormal,
          excedente: c.hoursExcess,
          color: c.clientColor,
        }))
        const valueByContract = analyst.contracts.map((c) => ({
          name: c.clientName,
          valorNormal: c.valueNormal,
          valorExcedente: c.valueExcess,
          color: c.clientColor,
        }))

        return (
          <AccordionItem key={analyst.analystId} value={analyst.analystId}>
            <AccordionTrigger>
              <div className="flex flex-1 flex-wrap items-center justify-between gap-2 pr-2">
                <span className="flex items-center gap-2">
                  <UserAvatar name={analyst.analystName} image={analyst.analystImage} className="h-8 w-8" />
                  <ColorBadge label={analyst.analystName} color={analyst.analystColor} solid />
                </span>
                <span className="text-xs text-muted-foreground">
                  {analyst.contracts.length} contrato(s) · {formatCurrency(analyst.totals.valueTotal)} ({periodLabel})
                </span>
              </div>
            </AccordionTrigger>
            <AccordionContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <ChartCard
                  title={`Horas normais x excedentes por contrato (${periodLabel})`}
                  data={hoursByContract}
                  tooltipDetails={branchTooltip(analyst.contracts, (c) => c.branches)}
                  nameKey="name"
                  series={HOURS_SERIES}
                  kind="bar-v"
                  onKindChange={() => {}}
                  allowedKinds={["bar-v"]}
                  colorKey="color"
                  valueFormatter={formatHours}
                  emptyMessage="Nenhum contrato no período."
                  pending={pending}
                />
                <ChartCard
                  title={`Valor normal x excedente por contrato (${periodLabel})`}
                  data={valueByContract}
                  tooltipDetails={branchTooltip(analyst.contracts, (c) => c.branches)}
                  nameKey="name"
                  series={VALUE_SERIES}
                  kind="bar-h"
                  onKindChange={() => {}}
                  allowedKinds={["bar-h"]}
                  colorKey="color"
                  valueFormatter={(v) => formatCurrency(v)}
                  emptyMessage="Nenhum contrato no período."
                  pending={pending}
                />
              </div>

              <ContractValuesSummary contracts={analyst.contracts} totals={analyst.totals} />
            </AccordionContent>
          </AccordionItem>
        )
      })}
    </Accordion>
  )
}
