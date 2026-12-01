"use client"

import { useEffect, useState } from "react"
import { ColorBadge } from "@/components/shared/color-badge"
import { WithTooltip } from "@/components/shared/with-tooltip"
import { Badge } from "@/components/ui/badge"
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip"

type Item = { id: string; name: string; color: string }

interface BadgeListProps {
  items: Item[]
  /** How many badges show inline; the rest are counted in a "+N" chip. */
  max?: number
}

/** A badge that may shrink inside its cell, ending a long name with an ellipsis. */
const SHRINKABLE = "min-w-0 max-w-full shrink [&_.MuiChip-label]:block!"

/** Single badge; only when its name is cut off does it get a tooltip with the full name. */
function NameBadge({ item }: { item: Item }) {
  // The observed element is outside the tooltip, which takes over the ref of what it wraps.
  const [node, setNode] = useState<HTMLSpanElement | null>(null)
  const [truncated, setTruncated] = useState(false)

  useEffect(() => {
    if (!node) return
    const check = () => {
      const label = node.querySelector(".MuiChip-label")
      if (label) setTruncated(label.scrollWidth > label.clientWidth)
    }
    const observer = new ResizeObserver(check)
    observer.observe(node)
    return () => observer.disconnect()
  }, [node, item.name])

  return (
    <span ref={setNode} className="flex min-w-0">
      <WithTooltip label={truncated ? item.name : undefined}>
        <span className="flex min-w-0">
          <ColorBadge label={item.name} color={item.color} className={SHRINKABLE} />
        </span>
      </WithTooltip>
    </span>
  )
}

/**
 * First `max` colored badges inline and a "+N" chip for the rest (analysts, requesters, setores,
 * types, clients). With hidden items, hovering the cell lists every one of them.
 */
export function BadgeList({ items, max = 2 }: BadgeListProps) {
  if (items.length === 0) return "-"
  const visible = items.slice(0, max)
  const hidden = items.length - visible.length

  if (hidden === 0) {
    return (
      <div className="flex min-w-0 max-w-full items-center gap-1">
        {visible.map((item) => (
          <NameBadge key={item.id} item={item} />
        ))}
      </div>
    )
  }
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <div className="flex min-w-0 max-w-full cursor-default items-center gap-1">
            {visible.map((item) => (
              <ColorBadge key={item.id} label={item.name} color={item.color} className={SHRINKABLE} />
            ))}
            {/* Never shrinks: the count must stay visible however long the names are. */}
            <Badge variant="secondary" className="shrink-0">
              +{hidden}
            </Badge>
          </div>
        }
      />
      <TooltipContent variant="surface">
        {/* Portaled, but React events still reach the row: clicking here must not open the record. */}
        <div data-no-row-click className="flex max-h-80 flex-col items-start gap-1 overflow-y-auto">
          {items.map((item) => (
            <ColorBadge key={item.id} label={item.name} color={item.color} />
          ))}
        </div>
      </TooltipContent>
    </Tooltip>
  )
}
