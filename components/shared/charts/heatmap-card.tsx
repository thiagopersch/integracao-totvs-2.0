"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PendingRegion } from "@/components/shared/pending-region"
import { ChartSkeleton } from "@/components/shared/skeletons"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useMediaQuery } from "@/hooks/use-media-query"
import { formatNumber } from "@/utils/format"

export interface HeatmapCardProps {
  title: string
  /** `values[row][col]` — rows are y labels, columns x labels. */
  values: number[][]
  rowLabels: string[]
  colLabels: string[]
  /** Label shown on the tooltip, e.g. "chamadas". */
  unit?: string
  /** Base color of the scale (hex or CSS color); defaults to the app's chart blue. */
  color?: string
  pending?: boolean
  emptyMessage?: string
}

/**
 * Compact heatmap (no chart library): an intensity grid that stays readable on phones because each
 * cell is a flexible square-ish block and the column labels are thinned out when there are many.
 */
export function HeatmapCard({ title, values: rawValues, rowLabels, colLabels: rawColLabels, unit = "", color = "var(--chart-2)", pending = false, emptyMessage = "Nenhum dado disponível" }: HeatmapCardProps) {
  // Phones (< md): wide grids (e.g. 24 hours) are folded into blocks of 3 columns so each cell stays tappable.
  const narrow = useMediaQuery("(max-width: 767px)")
  const fold = narrow && rawColLabels.length > 12 ? 3 : 1
  const colLabels = fold === 1 ? rawColLabels : Array.from({ length: Math.ceil(rawColLabels.length / fold) }, (_, i) => `${rawColLabels[i * fold]}–${rawColLabels[Math.min(rawColLabels.length - 1, i * fold + fold - 1)]}`)
  const values = fold === 1 ? rawValues : rawValues.map((row) => Array.from({ length: colLabels.length }, (_, i) => row.slice(i * fold, i * fold + fold).reduce((a, b) => a + b, 0)))
  const max = Math.max(0, ...values.flat())
  const colStep = fold === 1 && colLabels.length > 12 ? 3 : 1
  return (
    <PendingRegion pending={pending} skeleton={<div className="h-full surface p-4"><ChartSkeleton height={220} /></div>}>
      <Card className="h-full">
        <CardHeader>
          <CardTitle className="text-sm">{title}</CardTitle>
        </CardHeader>
        <CardContent>
          {max === 0 ? (
            <div className="flex h-[200px] items-center justify-center text-sm text-muted-foreground">{emptyMessage}</div>
          ) : (
            <div className="space-y-1" role="img" aria-label={`${title}: valor máximo ${max} ${unit}`.trim()}>
              {values.map((row, r) => (
                <div key={rowLabels[r]} className="flex items-center gap-1">
                  <span className="w-8 shrink-0 text-[11px] text-muted-foreground md:w-10 md:text-xs">{rowLabels[r]}</span>
                  <div className="grid min-w-0 flex-1 gap-[2px]" style={{ gridTemplateColumns: `repeat(${colLabels.length}, minmax(0, 1fr))` }}>
                    {row.map((v, c) => (
                      <Tooltip key={colLabels[c]} tapToOpen>
                        <TooltipTrigger
                          render={
                            <div
                              className="h-7 rounded-[3px] md:h-6"
                              style={{
                                backgroundColor: v === 0 ? "var(--muted)" : color,
                                opacity: v === 0 ? 0.5 : 0.2 + 0.8 * (v / max),
                              }}
                            />
                          }
                        />
                        {/* Same balloon as the other charts: the category on top, then color and value. */}
                        <TooltipContent variant="surface" className="!p-0">
                          <p className="border-b px-3 py-1.5 text-sm font-medium">
                            {rowLabels[r]} {colLabels[c]}
                          </p>
                          <p className="flex items-center gap-2 px-3 py-2 text-sm">
                            <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: color }} />
                            <span className="font-medium tabular-nums">{formatNumber(v)}</span>
                            <span className="text-muted-foreground">{unit}</span>
                          </p>
                        </TooltipContent>
                      </Tooltip>
                    ))}
                  </div>
                </div>
              ))}
              <div className="flex items-center gap-1">
                <span className="w-8 shrink-0 md:w-10" />
                <div className="grid min-w-0 flex-1 gap-[2px]" style={{ gridTemplateColumns: `repeat(${colLabels.length}, minmax(0, 1fr))` }}>
                  {colLabels.map((label, c) => (
                    <span key={label} className="truncate text-center text-[9px] text-muted-foreground md:text-[11px]">
                      {c % colStep === 0 ? label : ""}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </PendingRegion>
  )
}
