"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PendingRegion } from "@/components/shared/pending-region"
import { Skeleton } from "@/components/ui/skeleton"
import { ChartCard, type ChartCardProps } from "@/components/shared/charts/chart-card"
import type { ChartKind } from "@/components/shared/charts/chart-types"
import { cn } from "@/lib/utils"

/** A ChartCard that owns its chart-type state, so a tab can declare dozens of charts declaratively. */
export function InsightChart({ defaultKind, ...props }: Omit<ChartCardProps, "kind" | "onKindChange"> & { defaultKind: ChartKind }) {
  const [kind, setKind] = useState<ChartKind>(defaultKind)
  return <ChartCard {...props} kind={kind} onKindChange={setKind} />
}

export function SectionTitle({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <div className="pt-2">
      <h2 className="text-base font-semibold">{children}</h2>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

export function ChartGrid({ children, cols = 2 }: { children: ReactNode; cols?: 1 | 2 | 3 }) {
  return (
    <div className={cn("grid grid-cols-1 gap-4", cols >= 2 && "md:grid-cols-2", cols === 3 && "lg:grid-cols-3")}>{children}</div>
  )
}

export type KpiTone = "good" | "bad" | "warn" | "neutral"
const TONE_COLORS: Record<KpiTone, string | undefined> = {
  good: "var(--chart-good)",
  bad: "var(--chart-critical)",
  warn: "var(--chart-warning)",
  neutral: undefined,
}

export function KpiCard({ title, value, hint, tone = "neutral", pending = false }: { title: string; value: ReactNode; hint?: string; tone?: KpiTone; pending?: boolean }) {
  return (
    <PendingRegion pending={pending} skeleton={<Skeleton className="h-[92px] w-full" />}>
      <Card className="h-full">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">{title}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="break-words text-xl font-bold md:text-2xl" style={{ color: TONE_COLORS[tone] }}>
            {value}
          </div>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </CardContent>
      </Card>
    </PendingRegion>
  )
}

export function KpiGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">{children}</div>
}

export function InsightsError() {
  return <p className="py-8 text-center text-sm text-muted-foreground">Não foi possível carregar os dados agora. Tente novamente em instantes.</p>
}

/**
 * Mounts its children only when it is about to scroll into view, so a long tab fetches (and renders)
 * the sections below the fold on demand instead of all at once.
 */
export function LazySection({ children, minHeight = 280 }: { children: ReactNode; minHeight?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el || visible) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { rootMargin: "300px" }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [visible])

  return (
    <div ref={ref} style={visible ? undefined : { minHeight }}>
      {visible ? children : null}
    </div>
  )
}
