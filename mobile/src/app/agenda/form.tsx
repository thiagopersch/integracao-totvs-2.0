/** New / edit event (web event-form-dialog.tsx + recurrence-fields.tsx). */
import { Stack, router, useLocalSearchParams } from "expo-router"
import { useState } from "react"
import { View } from "react-native"

import { useRpc, useRpcMutation } from "@/api/rpc"
import { DateField, TimeField } from "@/components/datetime"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import { Button, Chip, ErrorState, Muted, Row, Screen, SkeletonList, SwitchRow, TextField } from "@/components/ui"
import { addDaysYmd, pad2, todayYmd, weekdayOf } from "@/lib/format"
import { ChangeOptions, type ChangeRequest } from "@/modules/agenda/change-options"
import { PeopleInput } from "@/modules/agenda/people-input"
import {
  NO_RECURRENCE,
  WEEKDAYS,
  WEEKDAY_LABELS,
  type AgendaCalendar,
  type ClientOption,
  type EventDetail,
  type EventForm,
  type EventScope,
  type Frequency,
  type Recurrence,
  type SendUpdates,
  type Weekday,
} from "@/modules/agenda/shared"
import { spacing } from "@/theme/theme"

type Params = {
  calendarId: string
  zone: string
  /** Present when editing. */
  eventId?: string
  day?: string
  start?: string
  end?: string
  guests?: string
}

const addMinutes = (wall: string, minutes: number) =>
  new Date(Date.parse(`${wall}:00Z`) + minutes * 60_000).toISOString().slice(0, 16)

/** A new event on `day` (web newForm): at the next half hour today, at 09:00 otherwise, with Meet. */
function newForm({ day, start, end, guests }: Params): EventForm {
  const now = new Date()
  const minutes =
    day === todayYmd() ? Math.min(1410, Math.ceil((now.getHours() * 60 + now.getMinutes()) / 30) * 30) : 9 * 60
  const wall = start ?? `${day ?? todayYmd()}T${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`
  return {
    title: "",
    allDay: false,
    start: wall,
    end: end ?? addMinutes(wall, 60),
    location: "",
    description: "",
    guests: guests ? guests.split(",") : [],
    meet: true,
    recurrence: { ...NO_RECURRENCE },
  }
}

export default function AgendaFormScreen() {
  const params = useLocalSearchParams<Params>()
  const editing = !!params.eventId
  const detail = useRpc<EventDetail>(
    "agenda.event",
    [{ calendarId: params.calendarId, eventId: params.eventId }, params.zone],
    { enabled: editing, retry: false }
  )

  const title = <Stack.Screen options={{ title: editing ? "Editar evento" : "Novo evento" }} />
  if (editing && detail.isPending) {
    return (
      <Screen>
        {title}
        <SkeletonList count={5} height={56} />
      </Screen>
    )
  }
  if (editing && detail.isError) {
    return (
      <Screen>
        {title}
        <ErrorState message={detail.error.message} onRetry={() => void detail.refetch()} />
      </Screen>
    )
  }
  return (
    <>
      {title}
      <Form params={params} detail={editing ? detail.data! : null} />
    </>
  )
}

function Form({ params, detail }: { params: Params; detail: EventDetail | null }) {
  const toast = useToast()
  // What the screen started from: an unchanged event is not saved, and etag detects other edits.
  const [original] = useState(() => (detail ? { form: detail.form, etag: detail.event.etag } : null))
  const [form, setForm] = useState<EventForm>(() => original?.form ?? newForm(params))
  const [calendarId, setCalendarId] = useState(params.calendarId)
  const [clientId, setClientId] = useState<string | null>(null)
  const [ask, setAsk] = useState<ChangeRequest | null>(null)
  const calendars = useRpc<AgendaCalendar[]>("agenda.calendars")
  const status = useRpc<{ can: { clients: boolean } }>("agenda.status")
  const clients = useRpc<ClientOption[]>("agenda.clientOptions", [], {
    enabled: !detail && !!status.data?.can.clients,
  })
  const create = useRpcMutation<{ data: { warning?: string } }>("agenda.create")
  const update = useRpcMutation<{ data: { warning?: string } }>("agenda.update")
  const saving = create.isPending || update.isPending
  const set = (patch: Partial<EventForm>) => setForm((current) => ({ ...current, ...patch }))

  const startDay = form.start.slice(0, 10)
  const startTime = form.start.slice(11, 16)
  const endDay = form.end.slice(0, 10)
  const endTime = form.end.slice(11, 16)

  /** Moving the start keeps the duration (web withStart). */
  const moveStart = (start: string) => {
    if (form.allDay) return set({ start, end: form.end < start ? start : form.end })
    const length = Date.parse(`${form.end}:00Z`) - Date.parse(`${form.start}:00Z`)
    set({ start, end: addMinutes(start, length > 0 ? length / 60_000 : 60) })
  }
  const toggleAllDay = (allDay: boolean) =>
    allDay
      ? set({ allDay, start: startDay, end: endDay })
      : set({ allDay, start: `${startDay}T09:00`, end: `${endDay || startDay}T10:00` })

  function save(scope: EventScope, sendUpdates: SendUpdates) {
    const done = (result: { data: { warning?: string } }) => {
      setAsk(null)
      toast(result.data?.warning ?? (detail ? "Evento atualizado" : "Evento criado"))
      // An edited occurrence may get another id: go back to the calendar.
      if (detail) router.dismissTo("/agenda")
      else router.back()
    }
    const failed = (error: Error) => {
      setAsk(null)
      toast(error.message, "error")
    }
    if (detail) {
      update.mutate(
        [{ calendarId, eventId: params.eventId, etag: original!.etag, scope, form, sendUpdates }, params.zone],
        { onSuccess: done, onError: failed }
      )
    } else {
      create.mutate([{ calendarId, form, sendUpdates, clientId }, params.zone], { onSuccess: done, onError: failed })
    }
  }

  function submit() {
    if (!form.title.trim()) return toast("Informe o título", "error")
    if (form.allDay ? form.end < form.start : form.end <= form.start) {
      return toast("O fim deve ser depois do início", "error")
    }
    const { recurrence } = form
    if (recurrence.ends === "until" && recurrence.freq !== "none" && !recurrence.until) {
      return toast("Informe até quando repetir", "error")
    }
    if (original && JSON.stringify(form) === JSON.stringify(original.form)) return router.back()
    const guests = form.guests.length > 0 || (original?.form.guests.length ?? 0) > 0
    const recurring = !!detail?.recurring
    if (!recurring && !guests) return save("this", "none")
    setAsk({
      kind: "save",
      recurring,
      // One occurrence can't have its own repetition rule.
      allowThis: !original || JSON.stringify(recurrence) === JSON.stringify(original.form.recurrence),
      guests,
      confirm: save,
    })
  }

  return (
    <>
      <Screen keyboard>
        <TextField label="Título" value={form.title} onChangeText={(title) => set({ title })} autoFocus={!detail} />
        <SwitchRow label="Dia inteiro" value={form.allDay} onChange={toggleAllDay} />
        <Row gap={spacing.md}>
          <View style={{ flex: 3 }}>
            <DateField
              label="Início"
              value={startDay}
              onChange={(d) => moveStart(form.allDay ? d : `${d}T${startTime}`)}
            />
          </View>
          {form.allDay ? null : (
            <View style={{ flex: 2 }}>
              <TimeField label="Hora" value={startTime} onChange={(t) => moveStart(`${startDay}T${t}`)} />
            </View>
          )}
        </Row>
        <Row gap={spacing.md}>
          <View style={{ flex: 3 }}>
            <DateField label="Fim" value={endDay} onChange={(d) => set({ end: form.allDay ? d : `${d}T${endTime}` })} />
          </View>
          {form.allDay ? null : (
            <View style={{ flex: 2 }}>
              <TimeField label="Hora" value={endTime} onChange={(t) => set({ end: `${endDay}T${t}` })} />
            </View>
          )}
        </Row>

        <RecurrenceFields
          value={form.recurrence}
          startDay={startDay}
          keepCustom={original?.form.recurrence.freq === "custom"}
          onChange={(recurrence) => set({ recurrence })}
        />

        <PeopleInput label="Convidados" value={form.guests} onChange={(guests) => set({ guests })} />
        <SwitchRow label="Videoconferência com Google Meet" value={form.meet} onChange={(meet) => set({ meet })} />
        <TextField label="Local" value={form.location} onChangeText={(location) => set({ location })} />
        <TextField
          label="Descrição"
          value={form.description}
          onChangeText={(description) => set({ description })}
          multiline
        />
        <PickerField
          label="Agenda"
          options={(calendars.data ?? [])
            .filter((c) => c.writable)
            .map((c) => ({ id: c.id, name: c.name, color: c.color }))}
          value={[calendarId]}
          onChange={(v) => v[0] && setCalendarId(v[0])}
          disabled={!!detail}
        />
        {!detail && status.data?.can.clients ? (
          <PickerField
            label="Cliente (opcional)"
            options={(clients.data ?? [])
              .filter((c) => c.active)
              .map((c) => ({ id: c.id, name: c.name, color: c.color }))}
            value={clientId ? [clientId] : []}
            onChange={(v) => setClientId(v[0] ?? null)}
            allowNone
          />
        ) : null}
        <Button title="Salvar" icon="checkmark" loading={saving && !ask} onPress={submit} />
        <Button title="Cancelar" variant="ghost" disabled={saving} onPress={() => router.back()} />
      </Screen>
      <ChangeOptions request={ask} busy={saving} onClose={() => setAsk(null)} />
    </>
  )
}

const FREQUENCIES = [
  { id: "none", name: "Não se repete" },
  { id: "daily", name: "Diariamente" },
  { id: "weekly", name: "Semanalmente" },
  { id: "monthly", name: "Mensalmente" },
  { id: "yearly", name: "Anualmente" },
]
const UNITS = { daily: "dia(s)", weekly: "semana(s)", monthly: "mês(es)", yearly: "ano(s)" }
const ENDS = [
  { id: "never", name: "Nunca termina" },
  { id: "until", name: "Em uma data" },
  { id: "count", name: "Depois de N vezes" },
]

function RecurrenceFields({
  value,
  startDay,
  keepCustom,
  onChange,
}: {
  value: Recurrence
  startDay: string
  /** The event already repeats in a way this form can't express. */
  keepCustom: boolean
  onChange: (value: Recurrence) => void
}) {
  const set = (patch: Partial<Recurrence>) => onChange({ ...value, ...patch })
  const days: Weekday[] = value.byDay.length ? value.byDay : [WEEKDAYS[weekdayOf(startDay || todayYmd())]]
  const repeats = value.freq !== "none" && value.freq !== "custom"
  const toggle = (day: Weekday) => {
    const next = days.includes(day) ? days.filter((d) => d !== day) : [...days, day]
    if (next.length) set({ byDay: next })
  }
  const number = (text: string, max: number) => Math.min(max, Math.max(1, Number(text.replace(/\D/g, "")) || 1))

  return (
    <View style={{ gap: spacing.md }}>
      <PickerField
        label="Repetição"
        options={keepCustom ? [...FREQUENCIES, { id: "custom", name: "Personalizada (manter)" }] : FREQUENCIES}
        value={[value.freq]}
        onChange={(v) => set({ freq: (v[0] ?? "none") as Frequency, byDay: [] })}
      />
      {repeats ? (
        <>
          <TextField
            label={`A cada ${UNITS[value.freq as keyof typeof UNITS]}`}
            value={String(value.interval)}
            onChangeText={(t) => set({ interval: number(t, 99) })}
            keyboardType="number-pad"
            selectTextOnFocus
          />
          {value.freq === "weekly" ? (
            <Row wrap gap={6}>
              {WEEKDAYS.map((day) => (
                <Chip key={day} label={WEEKDAY_LABELS[day]} selected={days.includes(day)} onPress={() => toggle(day)} />
              ))}
            </Row>
          ) : null}
          <PickerField
            label="Termina"
            options={ENDS}
            value={[value.ends]}
            onChange={(v) =>
              set({
                ends: (v[0] ?? "never") as Recurrence["ends"],
                until: value.until || addDaysYmd(startDay, 30),
              })
            }
          />
          {value.ends === "until" ? (
            <DateField label="Até" value={value.until} onChange={(until) => set({ until })} />
          ) : null}
          {value.ends === "count" ? (
            <TextField
              label="Quantidade de vezes"
              value={String(value.count)}
              onChangeText={(t) => set({ count: number(t, 730) })}
              keyboardType="number-pad"
              selectTextOnFocus
            />
          ) : null}
        </>
      ) : null}
      {value.freq === "custom" ? <Muted>A repetição atual é mantida como está no Google.</Muted> : null}
    </View>
  )
}
