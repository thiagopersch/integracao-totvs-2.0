"use client"

import { useSyncExternalStore } from "react"

const noopSubscribe = () => () => {}

/**
 * Date/time in the viewer's own timezone. The server renders in UTC, so the text is only filled in
 * after hydration (an invisible placeholder keeps the width) — avoids hydration mismatches.
 */
export function LocalDateTime({ value, className, dateOnly }: { value: string | Date; className?: string; dateOnly?: boolean }) {
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false)
  const date = typeof value === "string" ? new Date(value) : value
  const text = dateOnly ? date.toLocaleDateString("pt-BR") : date.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
  return (
    <time dateTime={date.toISOString()} className={className}>
      {hydrated ? text : <span className="invisible">00/00/0000, 00:00</span>}
    </time>
  )
}
