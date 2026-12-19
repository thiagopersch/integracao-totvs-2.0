"use client"

import { useState } from "react"
import { Loader2, Search, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DatePicker } from "@/components/ui/date-picker"
import { Field, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { TimePicker } from "@/components/ui/time-picker"
import { addDays, formatDay, toDay, toTime } from "@/lib/agenda/dates"
import { findFreeSlots, unknownCalendars, type Slot } from "@/lib/agenda/free-slots"
import type { FreeBusyCalendar } from "@/lib/google-calendar/types"
import { toast } from "@/lib/toast"
import { agendaFetch } from "./agenda-api"
import { GuestInput } from "./guest-input"

const DURATIONS = [15, 30, 45, 60, 90, 120].map((minutes) => ({ value: String(minutes), label: `${minutes} minutos` }))

type Result = { slots: Slot[]; unknown: string[]; people: string[] }

export function FreeSlotsSheet({
  open,
  onOpenChange,
  me,
  onPick,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The signed-in person's calendar, always part of the search. */
  me: string
  onPick: (slot: Slot, guests: string[]) => void
}) {
  const [people, setPeople] = useState<string[]>([])
  const [duration, setDuration] = useState("60")
  const [from, setFrom] = useState(() => toDay(new Date()))
  const [to, setTo] = useState(() => addDays(toDay(new Date()), 7))
  const [workStart, setWorkStart] = useState("09:00")
  const [workEnd, setWorkEnd] = useState("18:00")
  const [searching, setSearching] = useState(false)
  const [result, setResult] = useState<Result | null>(null)

  async function search() {
    if (!from || !to || !workStart || !workEnd || workEnd <= workStart) {
      toast.error("Informe o período e o expediente")
      return
    }
    setSearching(true)
    try {
      const emails = [...new Set([me.toLowerCase(), ...people])]
      const calendars = await agendaFetch<Record<string, FreeBusyCalendar>>("freebusy", { emails, from, to })
      // A person Google did not answer for must show up as unknown, never as free.
      const missing = emails.filter((email) => !calendars[email])
      setResult({
        slots: findFreeSlots(calendars, {
          from,
          to,
          durationMinutes: Number(duration),
          workStart,
          workEnd,
          now: new Date(),
        }),
        unknown: [...unknownCalendars(calendars), ...missing],
        people,
      })
    } catch (error) {
      toast.error((error as Error).message)
    }
    setSearching(false)
  }

  const byDay = new Map<string, Slot[]>()
  for (const slot of result?.slots ?? []) {
    const day = toDay(slot.start)
    byDay.set(day, [...(byDay.get(day) ?? []), slot])
  }

  return (
    <Sheet open={open} dirty={false} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 md:max-w-md">
        <SheetHeader>
          <SheetTitle>Encontrar horário livre</SheetTitle>
          <SheetDescription>Cruza a sua agenda com a das pessoas escolhidas, em dias úteis.</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4">
          <Field>
            <FieldLabel>Duração</FieldLabel>
            <Select items={DURATIONS} value={duration} onValueChange={(value) => value && setDuration(value)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DURATIONS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="slotPeople">Pessoas</FieldLabel>
            <GuestInput id="slotPeople" value={people} onChange={setPeople} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field>
              <FieldLabel htmlFor="slotFrom">De</FieldLabel>
              <DatePicker id="slotFrom" value={from} onValueChange={setFrom} />
            </Field>
            <Field>
              <FieldLabel htmlFor="slotTo">Até</FieldLabel>
              <DatePicker id="slotTo" value={to} onValueChange={setTo} />
            </Field>
            <Field>
              <FieldLabel htmlFor="workStart">Expediente de</FieldLabel>
              <TimePicker id="workStart" value={workStart} onValueChange={setWorkStart} />
            </Field>
            <Field>
              <FieldLabel htmlFor="workEnd">Até as</FieldLabel>
              <TimePicker id="workEnd" value={workEnd} onValueChange={setWorkEnd} />
            </Field>
          </div>
          <Button className="w-full" onClick={() => void search()} disabled={searching}>
            {searching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
            Buscar horários
          </Button>

          {searching && (
            <div className="space-y-2" role="status" aria-label="Carregando">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          )}

          {!searching && result && (
            <div className="space-y-3">
              {result.unknown.length > 0 && (
                <div className="flex gap-2 rounded-lg border border-amber-500/50 p-3 text-xs">
                  <TriangleAlert className="size-4 shrink-0 text-amber-500" aria-hidden />
                  <p className="min-w-0 break-words">
                    Sem acesso à disponibilidade de {result.unknown.join(", ")}. Os horários abaixo não consideram essas
                    agendas.
                  </p>
                </div>
              )}
              {result.slots.length === 0 && (
                <p className="text-sm text-muted-foreground">Nenhum horário em comum no período.</p>
              )}
              {[...byDay].map(([day, slots]) => (
                <div key={day}>
                  <p className="mb-1 text-sm font-medium capitalize">
                    {formatDay(day, { weekday: "long", day: "2-digit", month: "2-digit" })}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {slots.map((slot) => (
                      <Button key={slot.start} variant="outline" size="sm" onClick={() => onPick(slot, result.people)}>
                        {toTime(slot.start)} – {toTime(slot.end)}
                      </Button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
