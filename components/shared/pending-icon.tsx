import { WithTooltip } from "@/components/shared/with-tooltip"
import { cn } from "@/lib/utils"

/** Amber "!" marking a registration that still needs adjusting; `hint` explains it on hover or touch. */
export function PendingIcon({ hint, className }: { hint: string; className?: string }) {
  return (
    <WithTooltip label={hint} disabledSafe>
      <span
        role="img"
        aria-label={hint}
        className={cn("inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-amber-500 text-[11px] leading-none font-bold text-white", className)}
      >
        !
      </span>
    </WithTooltip>
  )
}
