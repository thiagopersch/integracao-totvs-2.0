"use client"

import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

interface WithTooltipProps {
  /** Tooltip text — nothing is wrapped when empty. */
  label?: ReactNode
  children: ReactElement
  /** Puts the trigger on a wrapping span — a disabled button gets no pointer events, so a tooltip
   *  that must show while it is disabled can't sit on the button itself. */
  disabledSafe?: boolean
  side?: "top" | "bottom" | "left" | "right"
}

/** Whether a node renders any text of its own (so it already has an accessible name). */
function hasText(node: ReactNode): boolean {
  return Children.toArray(node).some((n) =>
    typeof n === "string" || typeof n === "number" ? String(n).trim() !== "" : isValidElement(n) && hasText((n.props as { children?: ReactNode }).children)
  )
}

/** The app's Tooltip around a button — used instead of the native `title` attribute. */
export function WithTooltip({ label, children: child, disabledSafe, side }: WithTooltipProps) {
  if (!label) return child
  // A tooltip is not an accessible name: icon-only buttons would be announced as just "botão".
  const props = (isValidElement(child) ? child.props : {}) as { "aria-label"?: string; children?: ReactNode }
  const iconOnly = typeof label === "string" && !props["aria-label"] && !hasText(props.children)
  const children = iconOnly ? cloneElement(child, { "aria-label": label } as object) : child
  return (
    <Tooltip>
      {disabledSafe ? (
        <TooltipTrigger render={<span className="inline-flex" />}>{children}</TooltipTrigger>
      ) : (
        <TooltipTrigger render={children} />
      )}
      <TooltipContent side={side}>{label}</TooltipContent>
    </Tooltip>
  )
}
