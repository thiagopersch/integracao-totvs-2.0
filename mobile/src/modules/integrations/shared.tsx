/** Pieces the integration screens share: page loading states, schedule fields and lists of e-mails. */
import type { UseQueryResult } from "@tanstack/react-query"
import { Alert } from "react-native"

import { errorMessage } from "@/api/client"
import { rpcWithTimeout } from "@/api/rpc"
import { TimeField } from "@/components/datetime"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import { ErrorState, Screen, SkeletonList } from "@/components/ui"

export function Loaded<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => React.ReactNode }) {
  if (query.isPending) {
    return (
      <Screen>
        <SkeletonList />
      </Screen>
    )
  }
  if (!query.data) {
    return (
      <Screen>
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      </Screen>
    )
  }
  return <>{children(query.data)}</>
}

/** Runs an rpc with a toast and a refresh; returns the result, or null when it failed. */
export function useAct(refresh: () => void) {
  const toast = useToast()
  return async function act<T = unknown>(name: string, args: unknown[], success?: string): Promise<T | null> {
    try {
      const result = await rpcWithTimeout<T>(180_000, name, ...args)
      if (success) toast(success)
      refresh()
      return result
    } catch (e) {
      toast(errorMessage(e), "error")
      return null
    }
  }
}

export function confirmAction(title: string, message: string, label: string, run: () => void, destructive = true) {
  Alert.alert(title, message, [
    { text: "Cancelar", style: "cancel" },
    { text: label, style: destructive ? "destructive" : "default", onPress: run },
  ])
}

export const emails = (text: string) => text.split(/[;,\s]+/).map((e) => e.trim()).filter(Boolean)

export const sortOptions = (fields: [string, string][]) =>
  fields.flatMap(([field, label]) => [
    { id: `${field}:asc`, name: `${label} (crescente)` },
    { id: `${field}:desc`, name: `${label} (decrescente)` },
  ])

export const toSort = (value: string) => {
  const [field, direction] = value.split(":")
  return { field, direction }
}

export const LAST_DAY = "last"
export const DEFAULT_TIME = "08:00"
const DAYS = [LAST_DAY, ...Array.from({ length: 31 }, (_, i) => String(i + 1))]
export const SCHEDULES = [
  { id: "NONE", name: "Sem agendamento (manual)" },
  { id: "DAILY", name: "Diário" },
  { id: "WEEKLY", name: "Semanal (a partir da data em que foi salvo)" },
  { id: "MONTHLY", name: "Mensal" },
]

export function describeSchedule(s: { schedule: string; scheduleTime: string | null; dayOfMonth: number | null }) {
  const time = s.scheduleTime ?? DEFAULT_TIME
  if (s.schedule === "MONTHLY") return `Mensal, ${s.dayOfMonth ? `dia ${s.dayOfMonth}` : "último dia"} às ${time}`
  if (s.schedule === "DAILY") return `Diário às ${time}`
  if (s.schedule === "WEEKLY") return `Semanal às ${time}`
  return "Manual"
}

export type ScheduleValue = { schedule: string; scheduleTime: string; dayOfMonth: string }

export function ScheduleFields({ value, onChange }: { value: ScheduleValue; onChange: (patch: Partial<ScheduleValue>) => void }) {
  return (
    <>
      <PickerField
        label="Frequência"
        options={SCHEDULES}
        value={[value.schedule]}
        onChange={(v) => v[0] && onChange({ schedule: v[0] })}
      />
      {value.schedule === "MONTHLY" ? (
        <PickerField
          label="Dia do mês"
          options={DAYS.map((d) => ({ id: d, name: d === LAST_DAY ? "Último dia do mês" : `Dia ${d}` }))}
          value={[value.dayOfMonth]}
          onChange={(v) => v[0] && onChange({ dayOfMonth: v[0] })}
        />
      ) : null}
      {value.schedule !== "NONE" ? (
        <TimeField label="Horário" value={value.scheduleTime} onChange={(scheduleTime) => onChange({ scheduleTime })} />
      ) : null}
    </>
  )
}

export const schedulePayload = (value: ScheduleValue) => ({
  scheduleTime: value.schedule === "NONE" ? null : value.scheduleTime,
  dayOfMonth: value.dayOfMonth === LAST_DAY ? null : Number(value.dayOfMonth),
})
