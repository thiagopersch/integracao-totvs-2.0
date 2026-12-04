"use client"

import { DatePicker } from "@/components/ui/date-picker"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { weekdayOf } from "@/lib/agenda/dates"
import {
  WEEKDAYS,
  WEEKDAY_LABELS,
  describeRecurrence,
  type RecurrenceForm,
  type Weekday,
} from "@/lib/agenda/recurrence"
import { cn } from "@/lib/utils"

const FREQ_ITEMS = [
  { value: "none", label: "Não se repete" },
  { value: "daily", label: "Diariamente" },
  { value: "weekly", label: "Semanalmente" },
  { value: "monthly", label: "Mensalmente" },
  { value: "yearly", label: "Anualmente" },
]

const UNIT = { daily: "dia(s)", weekly: "semana(s)", monthly: "mês(es)", yearly: "ano(s)" } as const

const ENDS_ITEMS = [
  { value: "never", label: "Nunca termina" },
  { value: "until", label: "Em uma data" },
  { value: "count", label: "Depois de N vezes" },
]

export function RecurrenceFields({
  value,
  startDay,
  keepCustom,
  onChange,
}: {
  value: RecurrenceForm
  startDay: string
  /** The event already repeats in a way this form can't express. */
  keepCustom: boolean
  onChange: (value: RecurrenceForm) => void
}) {
  const set = (patch: Partial<RecurrenceForm>) => onChange({ ...value, ...patch })
  const items = keepCustom ? [...FREQ_ITEMS, { value: "custom", label: "Personalizada (manter)" }] : FREQ_ITEMS
  const days = value.byDay.length ? value.byDay : startDay ? [WEEKDAYS[weekdayOf(startDay)]] : []
  const toggle = (day: Weekday) => {
    const next = days.includes(day) ? days.filter((d) => d !== day) : [...days, day]
    if (next.length) set({ byDay: next })
  }
  const repeats = value.freq !== "none" && value.freq !== "custom"

  return (
    <div className="space-y-3">
      <div className={cn("grid gap-4", repeats && "md:grid-cols-[2fr_1fr_2fr]")}>
        <Field>
          <FieldLabel>Repetição</FieldLabel>
          <Select items={items} value={value.freq} onValueChange={(freq) => set({ freq: freq ?? "none", byDay: [] })}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {items.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {repeats && (
          <>
            <Field>
              <FieldLabel htmlFor="interval">A cada {UNIT[value.freq as keyof typeof UNIT]}</FieldLabel>
              <Input
                id="interval"
                type="number"
                min={1}
                max={99}
                value={value.interval}
                onChange={(e) => set({ interval: Math.min(99, Math.max(1, Number(e.target.value) || 1)) })}
              />
            </Field>
            <Field>
              <FieldLabel>Termina</FieldLabel>
              <Select items={ENDS_ITEMS} value={value.ends} onValueChange={(ends) => set({ ends: ends ?? "never" })}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ENDS_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </>
        )}
      </div>

      {value.freq === "weekly" && (
        <div role="group" aria-label="Dias da semana" className="flex flex-wrap gap-1">
          {WEEKDAYS.map((day) => (
            <button
              key={day}
              type="button"
              aria-pressed={days.includes(day)}
              onClick={() => toggle(day)}
              className={cn(
                "h-9 min-w-11 cursor-pointer rounded-full border px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring",
                days.includes(day) ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
              )}
            >
              {WEEKDAY_LABELS[day]}
            </button>
          ))}
        </div>
      )}

      {repeats && value.ends === "until" && (
        <Field>
          <FieldLabel htmlFor="until">Até</FieldLabel>
          <DatePicker id="until" value={value.until} onValueChange={(until) => set({ until })} />
        </Field>
      )}
      {repeats && value.ends === "count" && (
        <Field>
          <FieldLabel htmlFor="count">Quantidade de vezes</FieldLabel>
          <Input
            id="count"
            type="number"
            min={1}
            max={730}
            value={value.count}
            onChange={(e) => set({ count: Math.min(730, Math.max(1, Number(e.target.value) || 1)) })}
          />
        </Field>
      )}
      {value.freq !== "none" && (
        <FieldDescription>
          {describeRecurrence({ ...value, byDay: value.freq === "weekly" ? days : [] })}
        </FieldDescription>
      )}
    </div>
  )
}
