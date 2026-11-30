"use client"

import { AlertTriangle, Repeat } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { DatePicker } from "@/components/ui/date-picker"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import {
  endOfMonth,
  endOfYear,
  expandRecurrence,
  MAX_OCCURRENCES,
  RECURRENCE_FREQUENCIES,
  recurrenceOptionLabel,
  WEEKDAY_NAMES,
  WEEKDAY_SHORT,
  type RecurrenceFrequency,
} from "@/lib/demand-recurrence"
import { formatHours } from "@/lib/contract-usage"
import type { SeriesScope } from "@/schemas/demand.schema"

export type RecurrenceState = {
  enabled: boolean
  frequency: RecurrenceFrequency
  weekdays: number[]
  endDate: string
}

export function initialRecurrenceState(
  date: string,
  saved?: { frequency: string; weekdays: number[]; endDate: string | Date } | null,
): RecurrenceState {
  if (saved) {
    const end = typeof saved.endDate === "string" ? saved.endDate : saved.endDate.toISOString()
    return { enabled: true, frequency: saved.frequency as RecurrenceFrequency, weekdays: saved.weekdays, endDate: end.slice(0, 10) }
  }
  return { enabled: false, frequency: "WEEKDAYS", weekdays: date ? [new Date(`${date}T00:00:00Z`).getUTCDay()] : [1], endDate: date ? defaultEndDate(date) : "" }
}

/** End of the date's month — or of the next one when the date is already the month's last day. */
export function defaultEndDate(date: string): string {
  const end = endOfMonth(date)
  return end === date.slice(0, 10) ? endOfMonth(date, 1) : end
}

/** Dates the repeat generates (empty when off or incomplete). */
export function recurrenceDates(state: RecurrenceState, date: string): string[] {
  if (!state.enabled || !date || !state.endDate) return []
  return expandRecurrence({ frequency: state.frequency, weekdays: state.weekdays, startDate: date, endDate: state.endDate })
}

/** Client-side check matching the server schema — the message to show, or null when valid. */
export function recurrenceError(state: RecurrenceState, date: string): string | null {
  if (!state.enabled) return null
  if (!state.endDate) return "Informe até quando repetir"
  if (state.endDate < date) return "A data final deve ser igual ou depois da data da demanda"
  if (state.frequency === "CUSTOM" && state.weekdays.length === 0) return "Selecione ao menos um dia da semana"
  const count = recurrenceDates(state, date).length
  if (count === 0) return "Nenhuma data no período escolhido"
  if (count > MAX_OCCURRENCES) return `Máximo de ${MAX_OCCURRENCES} repetições — reduza o período`
  return null
}

interface DemandRecurrenceFieldsProps {
  value: RecurrenceState
  onChange: (next: RecurrenceState) => void
  /** The demand's date — the first day of the repeat. */
  date: string
  durationMinutes: number
  /** Demand already in a series: the rule only takes effect with "esta e as seguintes". */
  inSeries?: boolean
  showErrors?: boolean
}

/** "Repetir demanda" block of the Agendamento tab (Google Calendar-like options + period). */
export function DemandRecurrenceFields({ value, onChange, date, durationMinutes, inSeries, showErrors }: DemandRecurrenceFieldsProps) {
  const set = (patch: Partial<RecurrenceState>) => onChange({ ...value, ...patch })
  const dates = recurrenceDates(value, date)
  const error = recurrenceError(value, date)
  const count = Math.min(dates.length, MAX_OCCURRENCES + 1)
  const shortcuts = date
    ? [
        { label: "Fim deste mês", value: endOfMonth(date) },
        { label: "Fim do próximo mês", value: endOfMonth(date, 1) },
        { label: "Fim do ano", value: endOfYear(date) },
      ]
    : []

  return (
    <div className="space-y-4 rounded-xl border p-3">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="demand-repeat" className="flex items-center gap-2 font-medium">
          <Repeat className="h-4 w-4 text-muted-foreground" />
          Repetir demanda
        </Label>
        <Switch id="demand-repeat" size="sm" checked={value.enabled} onCheckedChange={(enabled) => set({ enabled, ...(enabled && date && (!value.endDate || value.endDate < date) ? { endDate: defaultEndDate(date) } : {}) })} />
      </div>
      {inSeries && (
        <FieldDescription>
          Esta demanda faz parte de uma repetição. Mudanças na regra valem ao salvar com &quot;Esta e as seguintes&quot;; desligar a repetição
          remove as seguintes.
        </FieldDescription>
      )}

      {value.enabled && (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field>
              <FieldLabel>Repetição</FieldLabel>
              <Select
                items={RECURRENCE_FREQUENCIES.map((f) => ({ value: f, label: recurrenceOptionLabel(f, date) }))}
                value={value.frequency}
                onValueChange={(v) => v && set({ frequency: v as RecurrenceFrequency })}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RECURRENCE_FREQUENCIES.map((f) => (
                    <SelectItem key={f} value={f}>
                      {recurrenceOptionLabel(f, date)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="recurrence-end">Repetir até</FieldLabel>
              <DatePicker id="recurrence-end" value={value.endDate} onValueChange={(endDate) => set({ endDate })} aria-invalid={showErrors && !!error} />
              <div className="flex flex-wrap gap-1">
                {shortcuts.map((s) => (
                  <Button
                    key={s.label}
                    type="button"
                    size="xs"
                    variant={value.endDate === s.value ? "outline" : "ghost"}
                    onClick={() => set({ endDate: s.value })}
                  >
                    {s.label}
                  </Button>
                ))}
              </div>
            </Field>
          </div>

          {value.frequency === "CUSTOM" && (
            <Field>
              <FieldLabel>Repetir nos dias</FieldLabel>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Dias da semana">
                {WEEKDAY_SHORT.map((short, day) => {
                  const active = value.weekdays.includes(day)
                  return (
                    <button
                      key={day}
                      type="button"
                      title={WEEKDAY_NAMES[day]}
                      aria-label={WEEKDAY_NAMES[day]}
                      aria-pressed={active}
                      onClick={() => set({ weekdays: active ? value.weekdays.filter((d) => d !== day) : [...value.weekdays, day].sort() })}
                      className={cn(
                        "flex h-9 w-9 items-center justify-center rounded-full border text-sm font-medium transition-colors",
                        active ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted",
                      )}
                    >
                      {short}
                    </button>
                  )
                })}
              </div>
            </Field>
          )}

          {error ? (
            showErrors || count > MAX_OCCURRENCES ? <FieldError errors={[{ message: error }]} /> : null
          ) : (
            <FieldDescription>
              {count} {count === 1 ? "demanda" : "demandas"}
              {durationMinutes > 0 && <> · {formatHours((count * durationMinutes) / 60)} no total</>}
              {" · "}de {formatYmd(dates[0])} até {formatYmd(dates[dates.length - 1])}
            </FieldDescription>
          )}
        </>
      )}
    </div>
  )
}

function formatYmd(value?: string) {
  if (!value) return "-"
  const [y, m, d] = value.split("-")
  return `${d}/${m}/${y}`
}

export type UsageExceedView = {
  period: string
  label: string
  contractedHours: number
  currentHours: number
  newHours: number
  totalHours: number
  excessHours: number
}

/** Months where the repeat reaches/passes the client's contract hours — body of the confirm dialog. */
export function RecurrenceExceedList({ exceed, clientName }: { exceed: UsageExceedView[]; clientName?: string }) {
  return (
    <div className="space-y-2">
      {exceed.map((e) => (
        <div key={e.period} className="flex gap-2 rounded-lg border border-orange-300 bg-orange-50 p-3 text-sm dark:border-orange-800 dark:bg-orange-950/30">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-orange-500" />
          <div>
            <p className="font-medium capitalize">{e.label}</p>
            <p className="text-muted-foreground">
              As demandas somam <strong className="text-foreground">{formatHours(e.totalHours)}</strong> ({formatHours(e.currentHours)} já lançadas +{" "}
              {formatHours(e.newHours)} destas demandas). O contrato {clientName ? `de ${clientName} ` : ""}é de{" "}
              <strong className="text-foreground">{formatHours(e.contractedHours)}</strong>
              {e.excessHours > 0 ? (
                <>
                  {" "}— <strong className="text-destructive">{formatHours(e.excessHours)} excedentes</strong>.
                </>
              ) : (
                <> — atinge o total do contrato.</>
              )}
            </p>
          </div>
        </div>
      ))}
    </div>
  )
}

/** "Esta demanda" / "Esta e as seguintes" choice of a demand in a series (edit and delete). */
export function SeriesScopeChoice({ value, onChange, action }: { value: SeriesScope; onChange: (v: SeriesScope) => void; action: "editar" | "excluir" }) {
  return (
    <RadioGroup value={value} onValueChange={(v) => onChange(v as SeriesScope)}>
      <div className="flex items-center gap-2">
        <RadioGroupItem value="this" id={`scope-this-${action}`} />
        <Label htmlFor={`scope-this-${action}`} className="font-normal">
          Esta demanda
        </Label>
      </div>
      <div className="flex items-center gap-2">
        <RadioGroupItem value="following" id={`scope-following-${action}`} />
        <Label htmlFor={`scope-following-${action}`} className="font-normal">
          Esta e as seguintes
        </Label>
      </div>
    </RadioGroup>
  )
}
