"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

const DURATION_MS = 300

export interface SlidingPanel {
  value: string
  content: React.ReactNode
}

/**
 * Every panel stays mounted (so its data and state are kept) and only the active one is visible.
 * Switching slides horizontally: each panel sits at translateX((index - activeIndex) * 100%).
 * While the slide runs all panels share the grid cell; afterwards inactive ones collapse to zero
 * height so the container follows the active panel.
 */
export function SlidingPanels({
  value,
  panels,
  className,
}: {
  value: string
  panels: SlidingPanel[]
  className?: string
}) {
  const activeIndex = Math.max(
    0,
    panels.findIndex((p) => p.value === value)
  )
  const [settled, setSettled] = React.useState(true)
  const first = React.useRef(true)

  React.useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    setSettled(false)
    const timer = setTimeout(() => setSettled(true), DURATION_MS)
    return () => clearTimeout(timer)
  }, [value])

  return (
    <div className={cn("grid overflow-x-clip", className)}>
      {panels.map((panel, index) => {
        const active = index === activeIndex
        const collapsed = !active && settled
        return (
          <div
            key={panel.value}
            role="tabpanel"
            data-slot="sliding-panel"
            data-state={active ? "active" : "inactive"}
            aria-hidden={!active}
            inert={!active}
            style={{
              gridArea: "1 / 1",
              transform: `translateX(${(index - activeIndex) * 100}%)`,
              transitionDuration: `${DURATION_MS}ms`,
              ...(collapsed ? { height: 0, overflow: "hidden", visibility: "hidden" } : null),
            }}
            className="min-w-0 transition-transform ease-out motion-reduce:transition-none"
          >
            {panel.content}
          </div>
        )
      })}
    </div>
  )
}
