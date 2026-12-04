"use client"

import { useMemo } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { DataTable } from "@/components/shared/data-table"
import { TruncatedText } from "@/components/shared/truncated-text"
import { formatDay } from "@/lib/agenda/dates"
import { RESPONSE_LABELS, type AgendaEvent } from "@/lib/agenda/events"
import { eventDays, startMillis } from "@/lib/agenda/layout"
import { eventTitle, timeRange } from "./event-labels"

type Row = {
  id: string
  when: number
  title: string
  calendar: string
  organizer: string
  response: string
  event: AgendaEvent
}

const dayOf = (event: AgendaEvent) =>
  formatDay(eventDays(event).first, { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" })

export function AgendaList({
  events,
  nameOf,
  colorOf,
  onOpen,
}: {
  events: AgendaEvent[]
  nameOf: (calendarId: string) => string
  colorOf: (calendarId: string) => string
  onOpen: (event: AgendaEvent) => void
}) {
  const rows = useMemo<Row[]>(
    () =>
      events
        .map((event) => ({
          id: `${event.calendarId}:${event.id}`,
          when: startMillis(event),
          title: eventTitle(event),
          calendar: nameOf(event.calendarId),
          organizer: event.organizerEmail ?? "",
          response: event.myResponse ? RESPONSE_LABELS[event.myResponse] : "",
          event,
        }))
        .sort((a, b) => a.when - b.when),
    [events, nameOf]
  )

  const columns = useMemo<ColumnDef<Row>[]>(
    () => [
      {
        accessorKey: "when",
        header: "Data",
        meta: { width: 170, exportValue: (row: Row) => dayOf(row.event) },
        cell: ({ row }) => dayOf(row.original.event),
      },
      { id: "time", header: "Horário", accessorFn: (row) => timeRange(row.event), meta: { width: 130 } },
      {
        accessorKey: "title",
        header: "Título",
        meta: { flex: 3, minWidth: 220 },
        cell: ({ row }) => <TruncatedText text={row.original.title} />,
      },
      {
        accessorKey: "calendar",
        header: "Agenda",
        meta: { flex: 2, minWidth: 180 },
        cell: ({ row }) => (
          <span className="flex min-w-0 items-center gap-2">
            <span
              aria-hidden
              className="size-2.5 shrink-0 rounded-full"
              style={{ background: colorOf(row.original.event.calendarId) }}
            />
            <TruncatedText text={row.original.calendar} />
          </span>
        ),
      },
      {
        accessorKey: "organizer",
        header: "Organizador",
        meta: { flex: 2, minWidth: 200 },
        cell: ({ row }) => <TruncatedText text={row.original.organizer || "-"} />,
      },
      { accessorKey: "response", header: "Minha resposta", meta: { width: 150 } },
    ],
    [colorOf]
  )

  return (
    <DataTable
      columns={columns}
      data={rows}
      pageSize={25}
      searchable={false}
      emptyMessage="Nenhum evento neste período."
      onRowClick={(row) => onOpen(row.event)}
    />
  )
}
