import { TriangleAlert } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { WithTooltip } from "@/components/shared/with-tooltip"

/** Small amber "needs attention" pill; `hint` explains it on hover, focus or touch. */
export function WarningBadge({ label, hint }: { label: string; hint: string }) {
  return (
    <WithTooltip label={hint} disabledSafe>
      <Badge variant="secondary" className="shrink-0 bg-amber-500/12 text-amber-700 dark:text-amber-300">
        <TriangleAlert className="mr-1 size-3" aria-hidden />
        {label}
      </Badge>
    </WithTooltip>
  )
}
