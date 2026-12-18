import { DEFAULT_REPORT_TIME } from "@/lib/report-schedule"
import type { RecordUserItem } from "@/components/shared/record-users-cell"
import { APP_TIME_ZONE } from "@/utils/format"

export interface SheetSyncRow {
  id: string
  /** Admin only: owner + users the sync was released to. */
  users?: RecordUserItem[]
  name: string
  spreadsheetUrl: string
  period: string
  clientIds: string[]
  branchIds: string[]
  analystIds: string[]
  schedule: string
  scheduleTime: string | null
  dayOfMonth: number | null
  syncOnDemandChange: boolean
  isActive: boolean
  nextRunAt: string | null
  pendingSyncAt: string | null
  lastRunAt: string | null
  lastRunStatus: string | null
  lastRunMessage: string | null
}

export interface GoogleAccount {
  serviceAccountEmail: string
  enabled: boolean
}

export type SelectItemOption = { id: string; name: string }
export type ClientOption = SelectItemOption & { color: string }

export const STATUS_BADGE: Record<string, { label: string; variant: "success" | "destructive" }> = {
  SUCCESS: { label: "Atualizada", variant: "success" },
  FAILED: { label: "Falhou", variant: "destructive" },
}

export const SCHEDULE_LABELS: Record<string, string> = {
  NONE: "Sem agendamento",
  DAILY: "Diário",
  WEEKLY: "Semanal (a partir da data em que foi salvo)",
  MONTHLY: "Mensal",
}

export const formatDateTime = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("pt-BR", {
        timeZone: APP_TIME_ZONE,
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—"

export function describeSchedule(s: Pick<SheetSyncRow, "schedule" | "scheduleTime" | "dayOfMonth">) {
  const time = s.scheduleTime ?? DEFAULT_REPORT_TIME
  if (s.schedule === "MONTHLY") return `Mensal, ${s.dayOfMonth ? `dia ${s.dayOfMonth}` : "último dia"} às ${time}`
  if (s.schedule === "DAILY") return `Diário às ${time}`
  if (s.schedule === "WEEKLY") return `Semanal às ${time}`
  return "Sem agendamento"
}

/** Active scheduled sync whose next run already passed: the scheduler is not firing it. */
export const isOverdue = (s: Pick<SheetSyncRow, "isActive" | "schedule" | "nextRunAt">, now = Date.now()) =>
  s.isActive && s.schedule !== "NONE" && !!s.nextRunAt && new Date(s.nextRunAt).getTime() < now - 5 * 60_000
