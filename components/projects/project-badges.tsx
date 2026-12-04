"use client"

import { ColorBadge } from "@/components/shared/color-badge"
import { WithTooltip } from "@/components/shared/with-tooltip"
import {
  PRIORITY_COLORS,
  PRIORITY_LABELS,
  PROJECT_HEALTH_COLORS,
  PROJECT_HEALTH_LABELS,
  PROJECT_STATUS_COLORS,
  PROJECT_STATUS_LABELS,
  TASK_STATUS_COLORS,
  TASK_STATUS_LABELS,
  type Priority,
  type ProjectHealth,
  type ProjectStatus,
  type TaskStatus,
} from "@/lib/projects"
import { projectNotices } from "@/lib/project-metrics"
import { cn } from "@/lib/utils"

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  return <ColorBadge label={PROJECT_STATUS_LABELS[status]} color={PROJECT_STATUS_COLORS[status]} />
}

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  return <ColorBadge label={TASK_STATUS_LABELS[status]} color={TASK_STATUS_COLORS[status]} />
}

/** Workflow stage (kanban column) of a task, in the project's own name and color. */
export function StageBadge({ stage }: { stage: { name: string; color: string } | null | undefined }) {
  if (!stage) return <span className="text-muted-foreground">-</span>
  return <ColorBadge label={stage.name} color={stage.color} />
}

export function PhaseBadge({ phase }: { phase: { name: string; color: string } | null | undefined }) {
  if (!phase) return <span className="text-muted-foreground">-</span>
  return (
    <span className="inline-flex items-center gap-1.5 text-xs">
      <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: phase.color }} />
      {phase.name}
    </span>
  )
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  return <ColorBadge label={PRIORITY_LABELS[priority]} color={PRIORITY_COLORS[priority]} />
}

/** RAG health dot + label; the tooltip lists why (computed reasons) and whether it was set manually. */
export function ProjectHealthBadge({
  health,
  auto = true,
  reasons = [],
  hideSource = false,
}: {
  health: ProjectHealth | null
  auto?: boolean
  reasons?: string[]
  /** Table cells: no inline "(manual)" — whether it is automatic or manual is told by the tooltip. */
  hideSource?: boolean
}) {
  if (!health) return <span className="text-muted-foreground">-</span>
  const tooltip = (
    <div className="max-w-xs space-y-1 text-xs">
      <p className="font-medium">{auto ? "Saúde calculada automaticamente" : "Saúde definida manualmente"}</p>
      {reasons.length ? (
        <ul className="list-disc pl-4">
          {reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      ) : (
        <p>Sem alertas: prazo, progresso e horas dentro do planejado.</p>
      )}
    </div>
  )
  return (
    <WithTooltip label={tooltip}>
      <span className="inline-flex cursor-default items-center gap-1.5 text-sm whitespace-nowrap">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: PROJECT_HEALTH_COLORS[health] }} />
        {PROJECT_HEALTH_LABELS[health]}
        {!auto && !hideSource && <span className="text-xs text-muted-foreground">(manual)</span>}
      </span>
    </WithTooltip>
  )
}

/** Thin progress bar with percentage. */
export function ProgressCell({ value, color }: { value: number; color?: string }) {
  const pct = Math.max(0, Math.min(100, value))
  return (
    <div className="flex min-w-24 items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%`, ...(color ? { backgroundColor: color } : {}) }} />
      </div>
      {/* Never rounds up to 100%: that reads as finished. */}
      <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">{pct >= 100 ? 100 : Math.min(99, Math.round(pct))}%</span>
    </div>
  )
}

/** "Prazo vencido" plus whatever `projectNotices` found, written out so it also reads on touch screens. */
export function ProjectNotices({ project, className }: { project: { status: ProjectStatus; progress: number; openCount: number; isOverdue: boolean }; className?: string }) {
  const notices = projectNotices(project)
  if (!project.isOverdue && notices.length === 0) return null
  return (
    <div className={cn("space-y-0.5 text-xs whitespace-normal", className)}>
      {project.isOverdue && <p className="font-medium text-destructive">Prazo do projeto vencido</p>}
      {notices.map((notice) => (
        <p key={notice} className="text-amber-700 dark:text-amber-400">
          {notice}
        </p>
      ))}
    </div>
  )
}
