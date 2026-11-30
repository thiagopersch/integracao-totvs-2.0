"use client"

import * as React from "react"
import Tooltip from "@mui/material/Tooltip"

import { cn } from "@/lib/utils"

/**
 * Single-line, truncated text that shows its full content in a tooltip — only when it is actually
 * cut off (checked on hover, so there is no measuring cost while the list renders).
 */
export function OverflowTooltip({
  title,
  children,
  className,
}: {
  /** Full text for the tooltip. Defaults to `children` when it is a string. */
  title?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  const ref = React.useRef<HTMLSpanElement>(null)
  const [open, setOpen] = React.useState(false)
  const full = title ?? children

  return (
    <Tooltip title={full} open={open} placement="right" enterDelay={300} disableInteractive>
      <span
        ref={ref}
        className={cn("block min-w-0 truncate", className)}
        onMouseEnter={() => {
          const el = ref.current
          if (el && el.scrollWidth > el.clientWidth) setOpen(true)
        }}
        onMouseLeave={() => setOpen(false)}
      >
        {children}
      </span>
    </Tooltip>
  )
}
