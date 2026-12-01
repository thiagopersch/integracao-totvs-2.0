"use client"

import { useEffect, useState } from "react"
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

interface TruncatedTextProps {
  text: string
  className?: string
}

/**
 * Truncates long text with an ellipsis and only shows a tooltip when the text actually overflows.
 * The width cap scales with the viewport so wide screens show more text instead of leaving the column empty.
 */
export function TruncatedText({ text, className }: TruncatedTextProps) {
  // The observed element is a wrapper outside the tooltip: wrapping the text span remounts it and
  // hands its ref to the tooltip, so the span itself can't be watched.
  const [node, setNode] = useState<HTMLSpanElement | null>(null)
  const [truncated, setTruncated] = useState(false)

  useEffect(() => {
    if (!node) return
    const checkOverflow = () => {
      const label = node.firstElementChild
      if (label) setTruncated(label.scrollWidth > label.clientWidth)
    }
    // Fires once on observe, then on every size change.
    const observer = new ResizeObserver(checkOverflow)
    observer.observe(node)
    return () => observer.disconnect()
  }, [node, text])

  const span = (
    <span className={cn("block min-w-0 max-w-[max(16rem,24vw)] flex-1 truncate", className)}>{text}</span>
  )

  return (
    <span ref={setNode} className="flex min-w-0 flex-1">
      {truncated ? (
        <Tooltip>
          <TooltipTrigger render={span} />
          <TooltipContent>{text}</TooltipContent>
        </Tooltip>
      ) : (
        span
      )}
    </span>
  )
}
