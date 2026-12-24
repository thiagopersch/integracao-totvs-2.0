import { USAGE_LEVEL_COLORS, USAGE_LEVEL_LABELS, formatHours, type UsageLevel } from "@/lib/contract-usage"
import { formatDateOnly } from "@/utils/format"
import { cn } from "@/lib/utils"
import { WithTooltip } from "@/components/shared/with-tooltip"

interface ContractUsageBarProps {
  usedHours: number
  contractedHours: number
  percent: number
  level: UsageLevel
  /** Breakdown shown in a tooltip when the client also has project hours (Gestão de Projetos). */
  demandHours?: number
  projectHours?: number
  /** Monthly allowance / extra hours of the month — shown in the tooltip when there are extras. */
  baseHours?: number
  extraHours?: number
  /** Month the consumption refers to — adds "Mês/Ano: 79% (estado)" to the tooltip. */
  monthLabel?: string
  /** "Escopo fechado": the figures accumulate from `since` instead of the month. */
  closedScope?: boolean
  since?: string | Date | null
  /** Shows only "used / total" over the bar (the percentage stays in the tooltip). */
  hidePercent?: boolean
  className?: string
}

/** Monthly contract consumption: "42,5h / 50h · 85%" over a bar tinted by usage level
 *  (green → yellow at 80% → orange at 90% → blue at 100% → red above). */
export function ContractUsageBar({
  usedHours,
  contractedHours,
  percent,
  level,
  demandHours,
  projectHours,
  baseHours,
  extraHours,
  monthLabel,
  closedScope,
  since,
  hidePercent,
  className,
}: ContractUsageBarProps) {
  const color = USAGE_LEVEL_COLORS[level]
  const percentLabel = `${percent.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`
  const bar = (
    <div className={cn("flex min-w-36 flex-col gap-1", className)}>
      <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
        <span className="text-muted-foreground">
          {formatHours(usedHours)} / {formatHours(contractedHours)}
        </span>
        {!hidePercent && (
          <span className="font-semibold" style={{ color: level === "ok" ? undefined : color }}>
            {percentLabel}
          </span>
        )}
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full transition-all"
          style={{ width: `${Math.min(percent, 100)}%`, backgroundColor: color }}
        />
      </div>
    </div>
  )
  const details = [
    closedScope && since ? `Escopo fechado: acumulado desde ${formatDateOnly(since)}` : null,
    extraHours ? `Franquia ${formatHours(baseHours ?? contractedHours - extraHours)} + extras ${formatHours(extraHours)}` : null,
    projectHours ? `Avulsas ${formatHours(demandHours ?? 0)} · Projetos ${formatHours(projectHours)}` : null,
  ].filter(Boolean)
  const summary = monthLabel ? `${monthLabel.charAt(0).toUpperCase()}${monthLabel.slice(1)}: ${percentLabel} (${USAGE_LEVEL_LABELS[level]})` : null
  if (!summary && details.length === 0) return bar
  const tooltip = summary ? (
    <div className="space-y-0.5">
      <p className="font-medium">{summary}</p>
      {details.map((d) => (
        <p key={d}>{d}</p>
      ))}
    </div>
  ) : (
    details.join(" — ")
  )
  return <WithTooltip label={tooltip}>{bar}</WithTooltip>
}
