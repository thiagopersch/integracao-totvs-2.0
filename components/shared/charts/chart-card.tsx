"use client"

import dynamic from "next/dynamic"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { ChartSkeleton } from "@/components/shared/skeletons"
import { PendingRegion } from "@/components/shared/pending-region"
import { ChartTypeSelect } from "@/components/shared/charts/chart-type-select"
import type { MultiTypeChartProps } from "@/components/shared/charts/multi-type-chart"
import type { ChartKind, ChartSeries } from "@/components/shared/charts/chart-types"

// The chart library (MUI X Charts) is only needed once a chart tab is opened — the default "Visão Geral" tab has none.
const MultiTypeChart = dynamic<MultiTypeChartProps>(
  () => import("@/components/shared/charts/multi-type-chart").then((m) => m.MultiTypeChart),
  { ssr: false, loading: () => <Skeleton className="h-[260px] w-full" /> }
)

export interface ChartCardProps {
  title: React.ReactNode
  data: Record<string, string | number | null>[]
  nameKey: string
  series: ChartSeries[]
  kind: ChartKind
  onKindChange: (kind: ChartKind) => void
  allowedKinds?: ChartKind[]
  colorByIndex?: boolean
  statusColorMap?: Record<string, string>
  colorKey?: string
  measure?: string
  onMeasureChange?: (key: string) => void
  emptyMessage?: string
  height?: number
  valueFormatter?: (value: number) => string
  /** Extra content under the hovered category's values (bar and line charts). */
  tooltipDetails?: MultiTypeChartProps["tooltipDetails"]
  /** Data depends on the selected period and a new one is loading. */
  pending?: boolean
  stacked?: boolean
  area?: boolean
  decimal?: boolean
  signed?: boolean
  /** Clicking a bar or slice opens what it counts. */
  onSelect?: (dataIndex: number) => void
}

export function ChartCard({
  title,
  data,
  nameKey,
  series,
  kind,
  onKindChange,
  allowedKinds,
  colorByIndex,
  statusColorMap,
  colorKey,
  measure,
  onMeasureChange,
  emptyMessage,
  height,
  valueFormatter,
  tooltipDetails,
  pending = false,
  stacked,
  area,
  decimal,
  signed,
  onSelect,
}: ChartCardProps) {
  return (
    <PendingRegion pending={pending} skeleton={<div className="h-full surface p-4"><ChartSkeleton height={height ?? 260} /></div>}>
      <Card className="h-full">
        <CardHeader className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center md:justify-between">
          <CardTitle className="min-w-0 text-sm">{title}</CardTitle>
          <ChartTypeSelect
            value={kind}
            onChange={onKindChange}
            allowedKinds={allowedKinds}
            series={series}
            measure={measure}
            onMeasureChange={onMeasureChange}
          />
        </CardHeader>
        <CardContent>
          <MultiTypeChart
            onSelect={onSelect}
            data={data}
            nameKey={nameKey}
            series={series}
            kind={kind}
            colorByIndex={colorByIndex}
            statusColorMap={statusColorMap}
            colorKey={colorKey}
            pieSeriesKey={measure}
            emptyMessage={emptyMessage}
            height={height ?? 260}
            valueFormatter={valueFormatter}
            tooltipDetails={tooltipDetails}
            stacked={stacked}
            area={area}
            decimal={decimal}
            signed={signed}
          />
        </CardContent>
      </Card>
    </PendingRegion>
  )
}
