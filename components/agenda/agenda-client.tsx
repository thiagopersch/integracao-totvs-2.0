"use client"

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { useRouter } from "next/navigation"
import { CalendarSearch, ChevronLeft, ChevronRight, ListFilter, Plus, RefreshCw, TriangleAlert } from "lucide-react"
import { DataTableFilterPanel, FilterPanelCollapse } from "@/components/shared/data-table-filter-panel"
import { PageHeader } from "@/components/shared/page-header"
import { Button } from "@/components/ui/button"
import { Combobox } from "@/components/ui/combobox"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { MultiSelect } from "@/components/ui/multi-select"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { useHasPermission } from "@/hooks/use-permissions"
import { DEFAULT_TIME_ZONE, TIME_ZONE_COOKIE, formatDay, toDay, toTime, toWall, wallToDate } from "@/lib/agenda/dates"
import { RESPONSE_LABELS, type AgendaCalendar, type AgendaEvent, type AgendaEventForm } from "@/lib/agenda/events"
import { AGENDA_VIEWS, isAgendaView, shiftAnchor, viewDays, type AgendaView, type DragRange } from "@/lib/agenda/layout"
import { NO_RECURRENCE } from "@/lib/agenda/recurrence"
import { cn } from "@/lib/utils"
import { toast } from "@/lib/toast"
import type { EventsResult } from "@/services/agenda.service"
import type { ConnectionStatus } from "@/services/google-calendar.service"
import { agendaFetch, useAgendaData } from "./agenda-api"
import { ChangeOptionsDialog } from "./change-options-dialog"
import { AgendaList } from "./agenda-list"
import { AgendaMonthGrid } from "./agenda-month-grid"
import { AgendaTimeGrid } from "./agenda-time-grid"
import { ConnectState } from "./connect-state"
import { EventDetailDialog } from "./event-detail-dialog"
import { EventFormDialog, type FormTarget } from "./event-form-dialog"
import { FreeSlotsSheet } from "./free-slots-sheet"
import { GuestInput } from "./guest-input"
import { useMoveEvent } from "./use-move-event"

type Props = {
  status: ConnectionStatus
  canConfigure: boolean
  /** Result of the last connection attempt, already turned into a message on the server. */
  connectError: string | null
  justConnected: boolean
}

const VIEW_KEY = "agenda:view"
const DIM_PAST_KEY = "agenda:dim-past"
const ZONE_KEY = "agenda:time-zone"
const GOOGLE_ZONE = "google"
const MAX_CALENDARS = 30
const COLLEAGUE_COLORS = ["#8e24aa", "#00897b", "#f4511e", "#6d4c41", "#3949ab", "#c0ca33", "#d81b60", "#546e7a"]

const RESPONSE_ITEMS = [
  { value: "all", label: "Todas" },
  ...Object.entries(RESPONSE_LABELS).map(([value, label]) => ({ value, label })),
]

type Filters = { calendars: string[] | null; response: string; colleagues: string[]; search: string }
const NO_FILTERS: Filters = { calendars: null, response: "all", colleagues: [], search: "" }

const noSubscribe = () => () => {}
const storedView = () => {
  try {
    return localStorage.getItem(VIEW_KEY) ?? ""
  } catch {
    return ""
  }
}

const storedDimPast = () => {
  try {
    return localStorage.getItem(DIM_PAST_KEY) === "1"
  } catch {
    return false
  }
}

const storedZone = () => {
  try {
    return localStorage.getItem(ZONE_KEY) ?? ""
  } catch {
    return ""
  }
}

const writeZoneCookie = (zone: string) => {
  document.cookie = `${TIME_ZONE_COOKIE}=${encodeURIComponent(zone)}; path=/; max-age=31536000; samesite=lax`
}

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

function periodTitle(view: AgendaView, anchor: string, days: string[]) {
  if (view === "month") return capitalized(formatDay(anchor, { month: "long", year: "numeric" }))
  const [first, last] = [days[0], days[days.length - 1]]
  const full = { day: "numeric", month: "short", year: "numeric" } as const
  return first === last
    ? formatDay(first, full)
    : `${formatDay(first, { day: "numeric", month: "short" })} – ${formatDay(last, full)}`
}

/** An empty form for a new event on `day`, at `minutes` or at the next half hour. */
function newForm(day: string, minutes?: number, patch: Partial<AgendaEventForm> = {}): AgendaEventForm {
  let start = minutes
  if (start === undefined) {
    const [hours, mins] = toTime(new Date()).split(":").map(Number)
    start = day === toDay(new Date()) ? Math.min(1410, Math.ceil((hours * 60 + mins) / 30) * 30) : 9 * 60
  }
  const wall = `${day}T${String(Math.floor(start / 60)).padStart(2, "0")}:${String(start % 60).padStart(2, "0")}`
  return {
    title: "",
    allDay: false,
    start: wall,
    end: toWall(new Date(wallToDate(wall).getTime() + 60 * 60_000)),
    location: "",
    description: "",
    guests: [],
    meet: true,
    recurrence: { ...NO_RECURRENCE },
    ...patch,
  }
}

/** Dates and the saved view only exist in the browser, so the calendar renders after mounting. */
export function AgendaClient(props: Props) {
  const saved = useSyncExternalStore(noSubscribe, storedView, () => null)
  const router = useRouter()
  const { justConnected } = props

  useEffect(() => {
    if (!justConnected) return
    toast.success("Agenda do Google conectada", { id: "agenda-connected" })
    router.replace("/operations/agenda")
  }, [justConnected, router])

  const ready = props.status.configured && props.status.connected
  if (saved !== null && ready) return <AgendaView {...props} savedView={saved} />

  return (
    <>
      <PageHeader title="Agenda" description="Sua agenda do Google" />
      {props.connectError && <ConnectError message={props.connectError} />}
      {saved === null ? (
        <Skeleton className="h-[60vh] w-full" />
      ) : (
        <ConnectState
          configured={props.status.configured}
          needsReauth={props.status.needsReauth}
          canConfigure={props.canConfigure}
        />
      )}
    </>
  )
}

function ConnectError({ message }: { message: string }) {
  return (
    <div role="alert" className="mb-4 flex gap-2 rounded-lg border border-destructive/50 p-3 text-sm">
      <TriangleAlert className="size-4 shrink-0 text-destructive" aria-hidden />
      <p>{message}</p>
    </div>
  )
}

function AgendaView({ status, canConfigure, connectError, savedView }: Props & { savedView: string }) {
  const canCreate = useHasPermission("agenda", "create")
  const canUpdate = useHasPermission("agenda", "update")
  const [dimPast, setDimPast] = useState(storedDimPast)
  const [pickedView, setPickedView] = useState<AgendaView | null>(null)
  // Phones open on a single day until the person picks something else.
  const [phone] = useState(() => window.matchMedia("(max-width: 767px)").matches)
  const view = pickedView ?? (isAgendaView(savedView) ? savedView : phone ? "1" : "week")
  const [anchor, setAnchor] = useState(() => toDay(new Date()))
  const days = useMemo(() => viewDays(view, anchor), [view, anchor])

  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [draft, setDraft] = useState<Filters>(NO_FILTERS)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [open, setOpen] = useState<AgendaEvent | null>(null)
  const [target, setTarget] = useState<FormTarget | null>(null)
  const [slotsOpen, setSlotsOpen] = useState(false)

  const calendars = useAgendaData("calendars", (signal) =>
    agendaFetch<AgendaCalendar[]>("calendars", undefined, signal)
  )
  const list = useMemo(() => calendars.data ?? [], [calendars.data])
  const primary = list.find((calendar) => calendar.primary)

  const defaultIds = useMemo(() => list.filter((c) => c.selected).map((c) => c.id), [list])
  const pickedIds = filters.calendars ?? defaultIds
  const ids = useMemo(
    () => [...new Set([...pickedIds, ...filters.colleagues])].slice(0, MAX_CALENDARS),
    [pickedIds, filters.colleagues]
  )

  // The person's choice, or the zone of their Google calendar. "" means "follow Google".
  const [pickedZone, setPickedZone] = useState(storedZone)
  const googleZone = primary?.timeZone ?? DEFAULT_TIME_ZONE
  const zone = pickedZone || googleZone
  const zoneItems = useMemo(
    () => [
      { value: GOOGLE_ZONE, label: `Google: ${googleZone}` },
      ...Intl.supportedValuesOf("timeZone").map((value) => ({ value, label: value })),
    ],
    [googleZone]
  )

  const eventsKey = calendars.data && ids.length ? `${days[0]}|${days[days.length - 1]}|${ids.join(",")}|${zone}` : null
  const events = useAgendaData(eventsKey, (signal) => {
    // Tells the server the zone, and the screen too once the events are back.
    writeZoneCookie(zone)
    return agendaFetch<EventsResult>("events", { calendarIds: ids, from: days[0], to: days[days.length - 1] }, signal)
  })

  // Changes made in Google show up when the person comes back to the tab.
  const { reload } = events
  useEffect(() => {
    window.addEventListener("focus", reload)
    return () => window.removeEventListener("focus", reload)
  }, [reload])

  const calendarColor = useCallback(
    (id: string) =>
      list.find((c) => c.id === id)?.color ??
      COLLEAGUE_COLORS[Math.max(0, filters.colleagues.indexOf(id)) % COLLEAGUE_COLORS.length],
    [list, filters.colleagues]
  )
  const colorOf = useCallback((event: AgendaEvent) => event.color ?? calendarColor(event.calendarId), [calendarColor])
  const move = useMoveEvent(events.data, events.reload)
  const nameOf = useCallback((id: string) => list.find((c) => c.id === id)?.name ?? id, [list])

  const shown = useMemo(() => {
    const term = filters.search.trim().toLowerCase()
    return (events.data?.events ?? []).filter(
      (event) =>
        (filters.response === "all" || event.myResponse === filters.response) &&
        (!term ||
          [event.title, event.location, event.organizerEmail, ...event.attendees.map((a) => a.email)].some((value) =>
            value?.toLowerCase().includes(term)
          ))
    )
  }, [events.data, filters])

  function changeView(next: AgendaView) {
    setPickedView(next)
    try {
      localStorage.setItem(VIEW_KEY, next)
    } catch {
      // Private mode: the choice just isn't remembered.
    }
  }

  function changeDimPast(next: boolean) {
    setDimPast(next)
    try {
      localStorage.setItem(DIM_PAST_KEY, next ? "1" : "0")
    } catch {
      // Private mode: the choice just isn't remembered.
    }
  }

  function changeZone(next: string) {
    const picked = next === GOOGLE_ZONE ? "" : next
    setPickedZone(picked)
    writeZoneCookie(picked || googleZone)
    // "Today" can be another day there.
    setAnchor(toDay(new Date()))
    try {
      localStorage.setItem(ZONE_KEY, picked)
    } catch {
      // Private mode: the choice just isn't remembered.
    }
  }

  const create = (form: AgendaEventForm) => primary && setTarget({ calendarId: primary.id, form })
  const onCreate =
    canCreate && primary ? (range: DragRange) => create(newForm(range.start.slice(0, 10), 0, range)) : undefined

  const activeFilters =
    Number(filters.calendars !== null) +
    Number(filters.response !== "all") +
    Number(filters.colleagues.length > 0) +
    Number(!!filters.search)
  const gridProps = {
    days,
    events: shown,
    colorOf,
    dimPast,
    onMove: canUpdate ? move.onMove : undefined,
    pendingMove: move.pending,
    onOpen: setOpen,
    onCreate,
    draft: target && !target.editing ? target.form : null,
    draftColor: calendarColor(target?.calendarId ?? primary?.id ?? ""),
  }
  const needsReauth =
    calendars.error?.code === "REAUTH" || events.error?.code === "REAUTH" || calendars.error?.code === "NOT_CONNECTED"
  const error = calendars.error ?? events.error

  return (
    <>
      <PageHeader
        title="Agenda"
        description={`${status.email ? `Google Agenda de ${status.email}` : "Sua agenda do Google"} · Fuso: ${zone}`}
      >
        <Button variant="outline" onClick={() => setSlotsOpen(true)}>
          <CalendarSearch className="mr-2 h-4 w-4" /> Horário livre
        </Button>
        {canCreate && (
          <Button
            disabled={!primary}
            onClick={() => create(newForm(days.includes(toDay(new Date())) ? toDay(new Date()) : days[0]))}
          >
            <Plus className="mr-2 h-4 w-4" /> Novo evento
          </Button>
        )}
      </PageHeader>
      {connectError && <ConnectError message={connectError} />}

      {needsReauth ? (
        <ConnectState configured needsReauth canConfigure={canConfigure} />
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => setAnchor(toDay(new Date()))}>
              Hoje
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Período anterior"
              onClick={() => setAnchor(shiftAnchor(view, anchor, -1))}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Próximo período"
              onClick={() => setAnchor(shiftAnchor(view, anchor, 1))}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            <h2 className="mr-auto font-heading text-base font-semibold" aria-live="polite">
              {periodTitle(view, anchor, days)}
            </h2>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Atualizar"
              onClick={() => {
                calendars.reload()
                events.reload()
              }}
            >
              <RefreshCw className={cn("h-4 w-4", events.refreshing && "animate-spin")} />
            </Button>
            <div className="w-64">
              <Label htmlFor="time-zone" className="sr-only">
                Fuso horário
              </Label>
              <Combobox
                id="time-zone"
                items={zoneItems}
                value={pickedZone || GOOGLE_ZONE}
                onValueChange={(value) => changeZone(value || GOOGLE_ZONE)}
              />
            </div>
            {view !== "list" && (
              <div className="flex items-center gap-2">
                <Switch id="dim-past" checked={dimPast} onCheckedChange={changeDimPast} />
                <Label htmlFor="dim-past">Esmaecer passados</Label>
              </div>
            )}
            <Button
              variant={activeFilters ? "secondary" : "outline"}
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen((v) => !v)}
            >
              <ListFilter className="mr-2 h-4 w-4" /> Filtros{activeFilters ? ` (${activeFilters})` : ""}
            </Button>
            <div className="w-36">
              <Select items={[...AGENDA_VIEWS]} value={view} onValueChange={(value) => value && changeView(value)}>
                <SelectTrigger className="w-full" aria-label="Visão">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {AGENDA_VIEWS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <FilterPanelCollapse open={filtersOpen}>
            <DataTableFilterPanel
              onApply={() => setFilters(draft)}
              onClear={() => {
                setDraft(NO_FILTERS)
                setFilters(NO_FILTERS)
              }}
            >
              <Field>
                <FieldLabel>Agendas</FieldLabel>
                <MultiSelect
                  items={list.map((c) => ({ value: c.id, label: c.name, color: c.color }))}
                  value={draft.calendars ?? defaultIds}
                  onValueChange={(value) => setDraft((d) => ({ ...d, calendars: value }))}
                  maxVisible={2}
                />
              </Field>
              <Field>
                <FieldLabel>Minha resposta</FieldLabel>
                <Select
                  items={RESPONSE_ITEMS}
                  value={draft.response}
                  onValueChange={(v) => setDraft((d) => ({ ...d, response: v ?? "all" }))}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RESPONSE_ITEMS.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="colleagues">Agendas de colegas</FieldLabel>
                <GuestInput
                  id="colleagues"
                  value={draft.colleagues}
                  onChange={(colleagues) => setDraft((d) => ({ ...d, colleagues }))}
                  hint="Aparece o que a sua conta Google pode ver."
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="search">Buscar no período</FieldLabel>
                <Input
                  id="search"
                  value={draft.search}
                  onChange={(e) => setDraft((d) => ({ ...d, search: e.target.value }))}
                  placeholder="Título, local ou pessoa"
                />
              </Field>
            </DataTableFilterPanel>
          </FilterPanelCollapse>

          {ids.length > 1 && (
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Agendas exibidas">
              {ids.map((id) => (
                <li key={id} className="flex items-center gap-1.5">
                  <span aria-hidden className="size-2.5 rounded-full" style={{ background: calendarColor(id) }} />
                  {nameOf(id)}
                </li>
              ))}
            </ul>
          )}

          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/50 p-3 text-sm"
            >
              <span className="min-w-0 flex-1">{error.message}</span>
              <Button size="sm" variant="outline" onClick={calendars.error ? calendars.reload : events.reload}>
                Tentar de novo
              </Button>
            </div>
          )}
          {!!events.data?.errors.length && (
            <p className="text-xs text-amber-600 dark:text-amber-400">
              Sem acesso a: {events.data.errors.map((e) => nameOf(e.calendarId)).join(", ")}.
            </p>
          )}

          {calendars.loading || events.loading ? (
            <Skeleton className="h-[60vh] w-full" />
          ) : !ids.length && calendars.data ? (
            <p className="py-12 text-center text-sm text-muted-foreground">Escolha ao menos uma agenda nos filtros.</p>
          ) : view === "list" ? (
            <AgendaList events={shown} nameOf={nameOf} colorOf={colorOf} onOpen={setOpen} />
          ) : view === "month" ? (
            <AgendaMonthGrid
              {...gridProps}
              month={anchor.slice(0, 7)}
              onShowDay={(day) => {
                setAnchor(day)
                changeView("1")
              }}
            />
          ) : (
            <AgendaTimeGrid {...gridProps} />
          )}
        </div>
      )}

      {open && (
        <EventDetailDialog
          key={`${open.calendarId}:${open.id}`}
          event={open}
          own={open.calendarId === primary?.id}
          calendarName={nameOf(open.calendarId)}
          onClose={() => setOpen(null)}
          onEdit={(next) => {
            setOpen(null)
            setTarget(next)
          }}
          onChanged={events.reload}
        />
      )}
      <ChangeOptionsDialog request={move.ask} busy={move.saving} onClose={move.cancel} />
      {target && (
        <EventFormDialog target={target} calendars={list} onClose={() => setTarget(null)} onSaved={events.reload} />
      )}
      <FreeSlotsSheet
        open={slotsOpen}
        onOpenChange={setSlotsOpen}
        me={primary?.id ?? status.email ?? ""}
        onPick={(slot, guests) => {
          if (!canCreate) return
          setSlotsOpen(false)
          create(newForm(toDay(slot.start), undefined, { start: toWall(slot.start), end: toWall(slot.end), guests }))
        }}
      />
    </>
  )
}
