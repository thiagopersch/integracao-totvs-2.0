/**
 * Agenda (web app/(dashboard)/operations/agenda): the same views (1–7 days, week, month, list),
 * filters, free-slot search and new event. On a phone the days are a list; the month is a small
 * grid with the chosen day's events below it.
 */
import { useQueryClient } from "@tanstack/react-query"
import { Stack, router } from "expo-router"
import { useMemo, useState } from "react"
import { Pressable, StyleSheet, Text, View } from "react-native"

import { useRpc } from "@/api/rpc"
import { PickerField, PickerSheet } from "@/components/picker"
import { SheetModal } from "@/components/sheet-modal"
import {
  Card,
  Chip,
  EmptyState,
  ErrorState,
  Fab,
  IconButton,
  Muted,
  Row,
  Screen,
  SkeletonList,
  SwitchRow,
  TextField,
} from "@/components/ui"
import { capitalize, formatDateShort, todayYmd, WEEKDAY_SHORT } from "@/lib/format"
import { ConnectState } from "@/modules/agenda/connect-state"
import { PeopleInput } from "@/modules/agenda/people-input"
import {
  COLLEAGUE_COLORS,
  MAX_CALENDARS,
  RESPONSE_LABELS,
  VIEWS,
  eventTitle,
  periodTitle,
  shiftAnchor,
  useAgendaPrefs,
  viewDays,
  type AgendaCalendar,
  type AgendaEvent,
  type AgendaStatus,
  type AgendaView,
} from "@/modules/agenda/shared"
import { SlotsSheet, type FreeSlot } from "@/modules/agenda/slots-sheet"
import { font, radius, spacing, useTheme } from "@/theme/theme"

type Filters = { calendars: string[] | null; response: string; colleagues: string[]; search: string }
const NO_FILTERS: Filters = { calendars: null, response: "all", colleagues: [], search: "" }

const RESPONSE_OPTIONS = [
  { id: "all", name: "Todas" },
  ...Object.entries(RESPONSE_LABELS).map(([id, name]) => ({ id, name })),
]
const DEFAULT_ZONE = "America/Sao_Paulo"

export default function AgendaScreen() {
  const status = useRpc<AgendaStatus>("agenda.status", [], { staleTime: 0 })

  if (status.isPending) {
    return (
      <Screen>
        <SkeletonList count={5} height={72} />
      </Screen>
    )
  }
  if (status.isError) {
    return (
      <Screen>
        <ErrorState message={status.error.message} onRetry={() => void status.refetch()} />
      </Screen>
    )
  }
  if (!status.data.configured || !status.data.connected) {
    return (
      <Screen refreshing={status.isRefetching} onRefresh={() => void status.refetch()}>
        <ConnectState
          configured={status.data.configured}
          needsReauth={status.data.needsReauth}
          canConfigure={status.data.canConfigure}
          onReturn={() => void status.refetch()}
        />
      </Screen>
    )
  }
  return <Calendar status={status.data} />
}

function Calendar({ status }: { status: AgendaStatus }) {
  const { colors } = useTheme()
  const client = useQueryClient()
  const { prefs, update } = useAgendaPrefs()
  const [anchor, setAnchor] = useState(() => todayYmd())
  const [selectedDay, setSelectedDay] = useState(() => todayYmd())
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [sheet, setSheet] = useState<"filters" | "views" | "slots" | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const calendars = useRpc<AgendaCalendar[]>("agenda.calendars", [], { retry: false })
  const list = useMemo(() => calendars.data ?? [], [calendars.data])
  const primary = list.find((c) => c.primary)
  const view: AgendaView = prefs?.view ?? "1"
  const zone = prefs?.zone || primary?.timeZone || DEFAULT_ZONE
  const days = useMemo(() => viewDays(view, anchor), [view, anchor])

  const defaultIds = useMemo(() => list.filter((c) => c.selected).map((c) => c.id), [list])
  const ids = [...new Set([...(filters.calendars ?? defaultIds), ...filters.colleagues])].slice(0, MAX_CALENDARS)

  const events = useRpc<{ events: AgendaEvent[]; errors: { calendarId: string; message: string }[]; today: string }>(
    "agenda.events",
    [{ calendarIds: ids, from: days[0], to: days[days.length - 1] }, zone],
    { enabled: !!prefs && !!calendars.data && ids.length > 0, retry: false, staleTime: 0 }
  )
  const today = events.data?.today ?? todayYmd()

  const colorOf = (event: AgendaEvent) =>
    event.color ??
    list.find((c) => c.id === event.calendarId)?.color ??
    COLLEAGUE_COLORS[Math.max(0, filters.colleagues.indexOf(event.calendarId)) % COLLEAGUE_COLORS.length]
  const nameOf = (id: string) => list.find((c) => c.id === id)?.name ?? id

  const term = filters.search.trim().toLowerCase()
  const shown = (events.data?.events ?? []).filter(
    (event) =>
      (filters.response === "all" || event.myResponse === filters.response) &&
      (!term ||
        [event.title, event.location, event.organizerEmail, ...event.attendees.map((a) => a.email)].some((value) =>
          value?.toLowerCase().includes(term)
        ))
  )
  const on = (day: string) =>
    shown
      .filter((e) => e.labels.first <= day && day <= e.labels.last)
      .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start))

  const activeFilters =
    Number(filters.calendars !== null) +
    Number(filters.response !== "all") +
    Number(filters.colleagues.length > 0) +
    Number(!!filters.search)

  const move = (direction: 1 | -1) => {
    const next = shiftAnchor(view, anchor, direction)
    setAnchor(next)
    setSelectedDay(next)
  }
  const openEvent = (event: AgendaEvent) =>
    router.push({
      pathname: "/agenda/event",
      params: {
        calendarId: event.calendarId,
        eventId: event.id,
        zone,
        calendarName: nameOf(event.calendarId),
        own: event.calendarId === primary?.id ? "1" : "",
      },
    })
  const newEvent = (patch: { day?: string; start?: string; end?: string; guests?: string[] } = {}) => {
    if (!primary) return
    router.push({
      pathname: "/agenda/form",
      params: {
        calendarId: primary.id,
        zone,
        day: patch.day ?? (days.includes(today) ? today : days[0]),
        ...(patch.start && patch.end ? { start: patch.start, end: patch.end } : {}),
        ...(patch.guests?.length ? { guests: patch.guests.join(",") } : {}),
      },
    })
  }
  const pickSlot = (slot: FreeSlot, guests: string[]) => {
    setSheet(null)
    newEvent({ day: slot.day, start: slot.startWall, end: slot.endWall, guests })
  }

  const needsReauth = [calendars.error, events.error].some(
    (e) => e && "code" in e && (e.code === "REAUTH" || e.code === "NOT_CONNECTED")
  )
  const error = calendars.error ?? events.error
  const loading = !prefs || calendars.isPending || (ids.length > 0 && events.isPending)

  const renderDay = (day: string, showEmpty: boolean) => {
    const items = on(day)
    if (!items.length && !showEmpty) return null
    return (
      <View key={day} style={{ gap: spacing.sm }}>
        <Text style={[font.small, { color: day === today ? colors.primary : colors.muted, fontWeight: "700" }]}>
          {day === today ? "Hoje · " : ""}
          {capitalize(formatDateShort(day))}
        </Text>
        {items.length === 0 ? <Muted>Sem eventos.</Muted> : null}
        {items.map((event) => (
          <Card
            key={`${event.calendarId}:${event.id}`}
            accent={colorOf(event)}
            onPress={() => openEvent(event)}
            style={prefs?.dimPast && event.past ? { opacity: 0.55 } : undefined}
          >
            <Row gap={spacing.sm}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text
                  style={[
                    font.body,
                    {
                      color: colors.text,
                      fontWeight: "600",
                      textDecorationLine: event.myResponse === "declined" ? "line-through" : "none",
                    },
                  ]}
                  numberOfLines={2}
                >
                  {eventTitle(event)}
                </Text>
                <Muted numberOfLines={1}>
                  {event.labels.time}
                  {event.location ? ` · ${event.location}` : ""}
                </Muted>
              </View>
              {event.meetLink ? <Chip label="Meet" icon="videocam-outline" /> : null}
            </Row>
          </Card>
        ))}
      </View>
    )
  }

  if (needsReauth) {
    return (
      <Screen>
        <ConnectState
          configured
          needsReauth
          canConfigure={status.canConfigure}
          onReturn={() => void client.invalidateQueries({ queryKey: ["rpc", "agenda"] })}
        />
      </Screen>
    )
  }

  const emptyList = view === "list" && !loading && days.every((day) => on(day).length === 0)

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Row gap={4}>
              <IconButton icon="search-outline" label="Horário livre" onPress={() => setSheet("slots")} />
              <IconButton
                icon="filter-outline"
                label="Filtros"
                badge={activeFilters > 0}
                onPress={() => setSheet("filters")}
              />
            </Row>
          ),
        }}
      />
      <Screen
        bottomInset={status.can.create ? 80 : 0}
        refreshing={refreshing}
        onRefresh={async () => {
          setRefreshing(true)
          try {
            await client.invalidateQueries({ queryKey: ["rpc", "agenda"] })
          } finally {
            setRefreshing(false)
          }
        }}
      >
        <Muted numberOfLines={2}>
          {status.email ? `Google Agenda de ${status.email}` : "Sua agenda do Google"} · Fuso: {zone}
        </Muted>
        <Row gap={spacing.sm}>
          <Chip
            label={VIEWS.find((v) => v.value === view)!.label}
            icon="calendar-outline"
            onPress={() => setSheet("views")}
          />
          <Chip
            label="Hoje"
            onPress={() => {
              setAnchor(today)
              setSelectedDay(today)
            }}
          />
          <View style={{ flex: 1 }} />
          <IconButton icon="chevron-back" label="Período anterior" onPress={() => move(-1)} />
          <IconButton icon="chevron-forward" label="Próximo período" onPress={() => move(1)} />
        </Row>
        <Text style={[font.heading, { color: colors.text }]}>{periodTitle(view, anchor, days)}</Text>

        {events.data?.errors.length ? (
          <Text style={[font.small, { color: colors.warning }]}>
            Não foi possível ler: {events.data.errors.map((e) => `${nameOf(e.calendarId)} (${e.message})`).join(", ")}
          </Text>
        ) : null}

        {error ? (
          <ErrorState
            message={error.message}
            onRetry={() => void (calendars.isError ? calendars.refetch() : events.refetch())}
          />
        ) : loading ? (
          <SkeletonList count={4} height={64} />
        ) : ids.length === 0 ? (
          <EmptyState icon="calendar-outline" title="Nenhuma agenda escolhida" message="Escolha agendas nos filtros." />
        ) : view === "month" ? (
          <>
            <MonthGrid
              days={days}
              month={anchor.slice(0, 7)}
              today={today}
              selected={selectedDay}
              onSelect={setSelectedDay}
              colorsOf={(day) => on(day).map(colorOf)}
            />
            {renderDay(selectedDay, true)}
          </>
        ) : emptyList ? (
          <EmptyState icon="calendar-outline" title="Nenhum evento no período" />
        ) : (
          days.map((day) => renderDay(day, view !== "list"))
        )}
      </Screen>
      {status.can.create && primary ? <Fab label="Novo evento" onPress={() => newEvent()} /> : null}

      <PickerSheet
        visible={sheet === "views"}
        title="Visão"
        options={VIEWS.map((v) => ({ id: v.value, name: v.label }))}
        selected={[view]}
        onClose={() => setSheet(null)}
        onChange={(v) => v[0] && update({ view: v[0] as AgendaView })}
      />
      <FilterSheet
        visible={sheet === "filters"}
        value={filters}
        calendars={list}
        defaultIds={defaultIds}
        zone={prefs?.zone ?? ""}
        googleZone={primary?.timeZone ?? DEFAULT_ZONE}
        dimPast={!!prefs?.dimPast}
        onClose={() => setSheet(null)}
        onApply={(next, nextZone, dimPast) => {
          setFilters(next)
          update({ zone: nextZone, dimPast })
          setSheet(null)
        }}
      />
      {sheet === "slots" ? (
        <SlotsSheet
          visible
          onClose={() => setSheet(null)}
          me={status.email ?? primary?.id ?? ""}
          zone={zone}
          onPick={status.can.create ? pickSlot : undefined}
        />
      ) : null}
    </>
  )
}

function FilterSheet({
  visible,
  value,
  calendars,
  defaultIds,
  zone,
  googleZone,
  dimPast,
  onClose,
  onApply,
}: {
  visible: boolean
  value: Filters
  calendars: AgendaCalendar[]
  defaultIds: string[]
  zone: string
  googleZone: string
  dimPast: boolean
  onClose: () => void
  onApply: (filters: Filters, zone: string, dimPast: boolean) => void
}) {
  const [draft, setDraft] = useState(value)
  const [draftZone, setDraftZone] = useState(zone)
  const [draftDim, setDraftDim] = useState(dimPast)
  const [opened, setOpened] = useState(false)
  // Each opening starts from what is applied.
  if (visible !== opened) {
    setOpened(visible)
    if (visible) {
      setDraft(value)
      setDraftZone(zone)
      setDraftDim(dimPast)
    }
  }
  const zones = useRpc<string[]>("agenda.zones", [], { enabled: visible, staleTime: Infinity })
  const zoneOptions = [
    { id: "google", name: `Google: ${googleZone}` },
    ...(zones.data ?? []).map((z) => ({ id: z, name: z })),
  ]

  return (
    <SheetModal
      visible={visible}
      title="Filtros"
      onClose={onClose}
      onClear={() => setDraft(NO_FILTERS)}
      onApply={() => onApply(draft, draftZone, draftDim)}
    >
      <PickerField
        label="Agendas"
        multiple
        options={calendars.map((c) => ({ id: c.id, name: c.name, color: c.color }))}
        value={draft.calendars ?? defaultIds}
        onChange={(ids) => setDraft((d) => ({ ...d, calendars: ids }))}
      />
      <PickerField
        label="Minha resposta"
        options={RESPONSE_OPTIONS}
        value={[draft.response]}
        onChange={(v) => setDraft((d) => ({ ...d, response: v[0] ?? "all" }))}
      />
      <PickerField
        label="Fuso horário"
        options={zoneOptions}
        value={[draftZone || "google"]}
        onChange={(v) => setDraftZone(!v[0] || v[0] === "google" ? "" : v[0])}
      />
      <PeopleInput
        label="Agendas de colegas"
        value={draft.colleagues}
        onChange={(colleagues) => setDraft((d) => ({ ...d, colleagues }))}
      />
      <TextField
        label="Buscar no período"
        icon="search-outline"
        value={draft.search}
        onChangeText={(search) => setDraft((d) => ({ ...d, search }))}
        placeholder="Título, local ou convidado"
      />
      <SwitchRow label="Esmaecer passados" value={draftDim} onChange={setDraftDim} />
    </SheetModal>
  )
}

function MonthGrid({
  days,
  month,
  today,
  selected,
  onSelect,
  colorsOf,
}: {
  days: string[]
  month: string
  today: string
  selected: string
  onSelect: (day: string) => void
  colorsOf: (day: string) => string[]
}) {
  const { colors } = useTheme()
  return (
    <View style={[styles.grid, { backgroundColor: colors.card, borderColor: colors.border }]}>
      {WEEKDAY_SHORT.map((name) => (
        <Text key={name} style={[styles.cell, font.tiny, { color: colors.muted, textAlign: "center" }]}>
          {capitalize(name)}
        </Text>
      ))}
      {days.map((day) => {
        const active = day === selected
        const dots = colorsOf(day)
        return (
          <Pressable
            key={day}
            onPress={() => onSelect(day)}
            accessibilityRole="button"
            accessibilityLabel={`${formatDateShort(day)}, ${dots.length} evento(s)`}
            accessibilityState={{ selected: active }}
            style={[styles.cell, styles.day, active && { backgroundColor: colors.primarySoft }]}
          >
            <Text
              style={[
                font.small,
                {
                  color: day === today ? colors.primary : day.startsWith(month) ? colors.text : colors.subtle,
                  fontWeight: day === today || active ? "700" : "400",
                },
              ]}
            >
              {Number(day.slice(8))}
            </Text>
            <Row gap={2} style={{ height: 6 }}>
              {dots.slice(0, 3).map((color, index) => (
                <View key={index} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: color }} />
              ))}
            </Row>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.xs,
  },
  cell: { width: `${100 / 7}%` },
  day: { alignItems: "center", justifyContent: "center", minHeight: 44, borderRadius: radius.sm, gap: 2 },
})
