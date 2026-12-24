"use client"

import { useEffect, useState, type ReactElement, type ReactNode } from "react"
import { ColorBadge } from "@/components/shared/color-badge"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { loadOptions } from "@/components/dashboard/dashboard-options"
import { branchSlices, type BranchSlice, type BranchUsage } from "@/lib/client-branch-split"
import type { BranchOption } from "@/lib/branches"
import { cn } from "@/lib/utils"
import { formatNumber } from "@/utils/format"
import { formatHours } from "@/lib/contract-usage"

/** A tooltip can't be scrolled, so a long list of branches is summarized. */
const MAX_BRANCHES = 10

export const branchHours = (slice: { minutes: number }) =>
  formatHours(slice.minutes / 60)
export const branchDemands = (slice: { count: number }) =>
  `${formatNumber(slice.count)} demanda${slice.count === 1 ? "" : "s"}`

const NO_BRANCHES: BranchOption[] = []

/** Branches of the clients the user sees (one request per page load, shared with the client pickers). */
export function useDashboardBranches(): BranchOption[] {
  const [branches, setBranches] = useState(NO_BRANCHES)
  useEffect(() => {
    let alive = true
    loadOptions()
      .then((o) => alive && setBranches(o.branches))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])
  return branches
}

export interface ClientBranchesProps {
  clientId: string
  /** Demand figures of this client; omit when the widget's data has no branch (badges only). */
  usage?: BranchUsage[]
  /** Value shown beside each badge (only with `usage`). */
  format?: (slice: BranchSlice) => ReactNode
  className?: string
  /** Leaves out branches without figures, where many clients share one tooltip. */
  hideIdle?: boolean
}

/** The client's branches as badges in their registered color; renders nothing without branches. */
export function ClientBranches({ clientId, usage, format = branchHours, className, hideIdle }: ClientBranchesProps) {
  const all = branchSlices(clientId, useDashboardBranches(), usage)
  const slices = hideIdle ? all.filter((s) => s.minutes > 0 || s.count > 0) : all
  if (slices.length === 0) return null
  const hidden = slices.length - MAX_BRANCHES
  return (
    <div className={cn("flex gap-1.5 text-xs", usage ? "flex-col" : "flex-wrap", className)}>
      {slices.slice(0, MAX_BRANCHES).map((slice) => (
        <div key={slice.id} className="flex items-center justify-between gap-3">
          <ColorBadge label={slice.name} color={slice.color} />
          {usage && <span className="shrink-0 tabular-nums">{format(slice)}</span>}
        </div>
      ))}
      {hidden > 0 && <p className="text-muted-foreground">e mais {hidden} filial(is)</p>}
    </div>
  )
}

/** `tooltipDetails` of a chart with one category per client: that client's branches. */
export function branchTooltip<T extends { clientId: string }>(
  rows: T[],
  usage?: (row: T) => BranchUsage[],
  format?: (slice: BranchSlice) => ReactNode
) {
  return function BranchTooltip(index: number) {
    const row = rows[index]
    if (!row) return null
    return (
      <ClientBranches clientId={row.clientId} usage={usage?.(row)} format={format} className="border-t px-3 py-2" />
    )
  }
}

export interface ClientDetailsProps extends Omit<ClientBranchesProps, "className" | "hideIdle"> {
  name: string
  color: string
  /** The widget's own figures for the client: [label, value]. */
  metrics?: [string, ReactNode][]
}

function ClientDetails({ name, color, metrics = [], clientId, usage, format }: ClientDetailsProps) {
  return (
    <div className="min-w-44 max-w-80 space-y-2 text-xs">
      <ColorBadge label={name} color={color} solid className="max-w-full" />
      {metrics.length > 0 && (
        <dl className="space-y-0.5">
          {metrics.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="shrink-0 font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <ClientBranches clientId={clientId} usage={usage} format={format} className="border-t pt-2" />
    </div>
  )
}

/** Hover (or tap) card of a client around a badge or a card: the widget's figures and the branches. */
export function ClientHover({ children, ...details }: ClientDetailsProps & { children: ReactElement }) {
  return (
    <Tooltip tapToOpen>
      <TooltipTrigger render={children} />
      <TooltipContent variant="surface">
        <ClientDetails {...details} />
      </TooltipContent>
    </Tooltip>
  )
}

/** A client badge that shows the client's details on hover. */
export function ClientBadge({ solid = true, ...props }: ClientDetailsProps & { solid?: boolean }) {
  return (
    <ClientHover {...props}>
      <span className="inline-flex max-w-full">
        <ColorBadge label={props.name} color={props.color} solid={solid} className="max-w-full" />
      </span>
    </ClientHover>
  )
}
