"use client"

import { useEffect, useState } from "react"
import { getReportScheduleHistory } from "@/actions/demand-report-schedules"
import { LoadError } from "@/components/shared/load-error"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"

type History = Awaited<ReturnType<typeof getReportScheduleHistory>>

/** Past sends of one rule: when, who/what started it, the outcome and the reason. */
export function ReportHistoryDialog({
  target,
  onClose,
  statusBadge,
  formatDateTime,
}: {
  target: { id: string; name: string } | null
  onClose: () => void
  statusBadge: Record<string, { label: string; variant: "success" | "destructive" | "secondary" | "outline" }>
  formatDateTime: (iso: string) => string
}) {
  const [state, setState] = useState<{ key: string; data: History | null; failed: boolean }>({ key: "", data: null, failed: false })
  const [attempt, setAttempt] = useState(0)
  const key = target ? `${target.id}:${attempt}` : ""

  useEffect(() => {
    if (!target) return
    let alive = true
    getReportScheduleHistory(target.id)
      .then((data) => alive && setState({ key: `${target.id}:${attempt}`, data, failed: false }))
      .catch(() => alive && setState({ key: `${target.id}:${attempt}`, data: null, failed: true }))
    return () => {
      alive = false
    }
  }, [target, attempt])

  const loading = !!key && state.key !== key
  const runs = state.data?.success ? state.data.runs : []

  return (
    <Dialog open={!!target} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Histórico de envios — {target?.name}</DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-3">
          {loading ? (
            <Skeleton className="h-32 w-full" />
          ) : state.failed || (state.data && !state.data.success) ? (
            <LoadError
              message={state.data && !state.data.success ? state.data.error : "O histórico não respondeu."}
              onRetry={() => setAttempt((n) => n + 1)}
            />
          ) : runs.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum envio registrado.</p>
          ) : (
            <ul className="divide-y">
              {runs.map((run) => {
                const badge = statusBadge[run.status]
                return (
                  <li key={run.id} className="space-y-1 py-2 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{formatDateTime(new Date(run.at).toISOString())}</span>
                      {badge && <Badge variant={badge.variant}>{badge.label}</Badge>}
                      <span className="text-xs text-muted-foreground">{run.by}</span>
                    </div>
                    <p className="break-words text-muted-foreground">{run.message || "—"}</p>
                  </li>
                )
              })}
            </ul>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}
