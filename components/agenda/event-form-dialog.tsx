"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"
import { createAgendaEvent, updateAgendaEvent } from "@/actions/agenda"
import { AsyncAutocomplete } from "@/components/ui/async-autocomplete"
import { Button } from "@/components/ui/button"
import { DatePicker } from "@/components/ui/date-picker"
import { DateTimePicker } from "@/components/ui/date-time-picker"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { useHasPermission } from "@/hooks/use-permissions"
import { toWall, wallToDate } from "@/lib/agenda/dates"
import type { AgendaCalendar, AgendaEventForm } from "@/lib/agenda/events"
import { sameRecurrence } from "@/lib/agenda/recurrence"
import { toast } from "@/lib/toast"
import { eventFormSchema, type EventScope } from "@/schemas/agenda.schema"
import { ChangeOptionsDialog, type ChangeRequest, type SendUpdates } from "./change-options-dialog"
import { GuestInput } from "./guest-input"
import { RecurrenceFields } from "./recurrence-fields"

export type FormTarget = {
  calendarId: string
  form: AgendaEventForm
  /** Set when editing an existing event. */
  editing?: { eventId: string; etag: string; recurring: boolean }
}

const MINUTE = 60_000

/** Moving the start keeps the duration. */
function withStart(form: AgendaEventForm, start: string): AgendaEventForm {
  if (!start) return { ...form, start }
  if (form.allDay) return { ...form, start, end: form.end < start ? start : form.end }
  const length = form.start && form.end ? wallToDate(form.end).getTime() - wallToDate(form.start).getTime() : 0
  const duration = length > 0 ? length : 60 * MINUTE
  return { ...form, start, end: toWall(new Date(wallToDate(start).getTime() + duration)) }
}

function withAllDay(form: AgendaEventForm, allDay: boolean): AgendaEventForm {
  const start = form.start.slice(0, 10)
  const end = form.end.slice(0, 10)
  return allDay
    ? { ...form, allDay, start, end }
    : { ...form, allDay, start: `${start}T09:00`, end: `${end || start}T10:00` }
}

/** Mount it only while open (with a `key` per target): it starts from `target`. */
export function EventFormDialog({
  target,
  calendars,
  onClose,
  onSaved,
}: {
  target: FormTarget
  calendars: AgendaCalendar[]
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState(target.form)
  const [calendarId, setCalendarId] = useState(target.calendarId)
  const [clientId, setClientId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [ask, setAsk] = useState<ChangeRequest | null>(null)
  const canLinkClient = useHasPermission("clients", "read")
  const editing = target.editing
  const set = (patch: Partial<AgendaEventForm>) => setForm((current) => ({ ...current, ...patch }))
  const writable = calendars.filter((calendar) => calendar.writable)
  const calendarItems = writable.map((calendar) => ({ value: calendar.id, label: calendar.name }))

  async function save(scope: EventScope, sendUpdates: SendUpdates) {
    setSaving(true)
    const result = editing
      ? await updateAgendaEvent({ calendarId, eventId: editing.eventId, etag: editing.etag, scope, form, sendUpdates })
      : await createAgendaEvent({ calendarId, form, sendUpdates, clientId })
    setSaving(false)
    setAsk(null)
    if (!result.success) {
      toast.error(result.error)
      // Someone else changed it: what is on screen is stale.
      if (result.code === "CONFLICT") onSaved()
      return
    }
    toast.success(editing ? "Evento atualizado" : "Evento criado")
    const warning = (result.data as { warning?: string }).warning
    if (warning) toast.warning(warning, { duration: 10000 })
    onSaved()
    onClose()
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const parsed = eventFormSchema.safeParse(form)
    if (!parsed.success) {
      toast.error(parsed.error.issues[0].message)
      return
    }
    if (editing && JSON.stringify(form) === JSON.stringify(target.form)) {
      onClose()
      return
    }
    const guests = form.guests.length > 0 || target.form.guests.length > 0
    const recurring = !!editing?.recurring
    if (!recurring && !guests) {
      void save("this", "none")
      return
    }
    setAsk({
      kind: "save",
      recurring,
      allowThis: sameRecurrence(form.recurrence, target.form.recurrence),
      guests,
      confirm: (scope, sendUpdates) => void save(scope, sendUpdates),
    })
  }

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Editar evento" : "Novo evento"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <DialogBody>
              <Field>
                <FieldLabel htmlFor="title">Título</FieldLabel>
                <Input id="title" autoFocus value={form.title} onChange={(e) => set({ title: e.target.value })} />
              </Field>

              <div className="flex items-center gap-2">
                <Switch
                  id="allDay"
                  checked={form.allDay}
                  onCheckedChange={(allDay) => setForm((f) => withAllDay(f, allDay))}
                />
                <Label htmlFor="allDay">Dia inteiro</Label>
              </div>
              <div className="grid gap-4">
                <Field>
                  <FieldLabel htmlFor="start">Início</FieldLabel>
                  {form.allDay ? (
                    <DatePicker
                      id="start"
                      value={form.start}
                      onValueChange={(start) => setForm((f) => withStart(f, start))}
                    />
                  ) : (
                    <DateTimePicker
                      id="start"
                      className="grid-cols-[minmax(0,1fr)_9.5rem]"
                      value={form.start}
                      onValueChange={(start) => setForm((f) => withStart(f, start))}
                    />
                  )}
                </Field>
                <Field>
                  <FieldLabel htmlFor="end">Fim</FieldLabel>
                  {form.allDay ? (
                    <DatePicker id="end" value={form.end} onValueChange={(end) => set({ end })} />
                  ) : (
                    <DateTimePicker
                      id="end"
                      className="grid-cols-[minmax(0,1fr)_9.5rem]"
                      value={form.end}
                      onValueChange={(end) => set({ end })}
                    />
                  )}
                </Field>
              </div>

              <RecurrenceFields
                value={form.recurrence}
                startDay={form.start.slice(0, 10)}
                keepCustom={target.form.recurrence.freq === "custom"}
                onChange={(recurrence) => set({ recurrence })}
              />

              <Field>
                <FieldLabel htmlFor="guests">Convidados</FieldLabel>
                <GuestInput id="guests" value={form.guests} onChange={(guests) => set({ guests })} />
              </Field>

              <div className="flex items-center gap-2">
                <Switch id="meet" checked={form.meet} onCheckedChange={(meet) => set({ meet })} />
                <Label htmlFor="meet">Videoconferência com Google Meet</Label>
              </div>

              <Field>
                <FieldLabel htmlFor="location">Local</FieldLabel>
                <Input id="location" value={form.location} onChange={(e) => set({ location: e.target.value })} />
              </Field>
              <Field>
                <FieldLabel htmlFor="description">Descrição</FieldLabel>
                <Textarea
                  id="description"
                  rows={4}
                  value={form.description}
                  onChange={(e) => set({ description: e.target.value })}
                />
              </Field>

              <div className="grid gap-4 md:grid-cols-2">
                <Field>
                  <FieldLabel>Agenda</FieldLabel>
                  <Select
                    items={calendarItems}
                    value={calendarId}
                    onValueChange={(id) => id && setCalendarId(id)}
                    disabled={!!editing}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {calendarItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                {!editing && canLinkClient && (
                  <Field>
                    <FieldLabel htmlFor="client">Cliente (opcional)</FieldLabel>
                    <AsyncAutocomplete
                      id="client"
                      entity="clients"
                      value={clientId}
                      onValueChange={(id) => setClientId(id || null)}
                    />
                  </Field>
                )}
              </div>
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Salvar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ChangeOptionsDialog request={ask} busy={saving} onClose={() => setAsk(null)} />
    </>
  )
}
