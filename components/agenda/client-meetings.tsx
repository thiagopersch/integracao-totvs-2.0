"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import type { ColumnDef } from "@tanstack/react-table"
import { ArrowLeft, ExternalLink, Loader2, Video } from "lucide-react"
import { DataTable } from "@/components/shared/data-table"
import { PageHeader } from "@/components/shared/page-header"
import { TruncatedText } from "@/components/shared/truncated-text"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { formatDay, toDay, toTime } from "@/lib/agenda/dates"
import { toast } from "@/lib/toast"
import type { ClientMeeting } from "@/services/agenda.service"
import { agendaFetch, useAgendaData } from "./agenda-api"
import { ConnectButton } from "./connect-state"

type Page = { items: ClientMeeting[]; nextCursor: string | null }

const when = (meeting: ClientMeeting) => {
  if (!meeting.start) return "-"
  const day = formatDay(meeting.allDay ? meeting.start : toDay(meeting.start), {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  })
  return meeting.allDay ? day : `${day} ${toTime(meeting.start)}`
}

const external = { target: "_blank", rel: "noopener noreferrer" }

export function ClientMeetings({ client }: { client: { id: string; name: string } }) {
  const path = (cursor?: string) =>
    `clients/${client.id}/meetings${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`
  const first = useAgendaData(client.id, (signal) => agendaFetch<Page>(path(), undefined, signal))
  const [more, setMore] = useState<Page | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)

  const items = useMemo(() => [...(first.data?.items ?? []), ...(more?.items ?? [])], [first.data, more])
  const cursor = more ? more.nextCursor : (first.data?.nextCursor ?? null)
  const needsConnection = first.error?.code === "NOT_CONNECTED" || first.error?.code === "REAUTH"

  async function loadMore() {
    if (!cursor) return
    setLoadingMore(true)
    try {
      const page = await agendaFetch<Page>(path(cursor))
      setMore((current) => ({ items: [...(current?.items ?? []), ...page.items], nextCursor: page.nextCursor }))
    } catch (error) {
      toast.error((error as Error).message)
    }
    setLoadingMore(false)
  }

  const columns = useMemo<ColumnDef<ClientMeeting>[]>(
    () => [
      {
        id: "start",
        header: "Data",
        // Sorting by the ISO value keeps the dates in order.
        accessorFn: (row) => row.start ?? "",
        meta: { width: 170, exportValue: (row: ClientMeeting) => when(row) },
        cell: ({ row }) => when(row.original),
      },
      {
        accessorKey: "title",
        header: "Título",
        meta: { flex: 3, minWidth: 240 },
        cell: ({ row }) =>
          row.original.accessible ? (
            <TruncatedText text={row.original.title} />
          ) : (
            <span className="text-muted-foreground">Sem acesso no seu Google</span>
          ),
      },
      {
        accessorKey: "organizer",
        header: "Organizador",
        meta: { flex: 2, minWidth: 200 },
        cell: ({ row }) => <TruncatedText text={row.original.organizer || "-"} />,
      },
      {
        id: "upcoming",
        header: "Situação",
        accessorFn: (row) => (!row.accessible ? "" : row.upcoming ? "Próxima" : "Realizada"),
        meta: { width: 170 },
        cell: ({ row }) =>
          row.original.accessible ? (
            <span className="flex gap-1">
              <Badge variant={row.original.upcoming ? "success" : "outline"}>
                {row.original.upcoming ? "Próxima" : "Realizada"}
              </Badge>
              {row.original.recurring && <Badge variant="outline">Série</Badge>}
            </span>
          ) : (
            "-"
          ),
      },
      {
        id: "actions",
        meta: { width: 110 },
        cell: ({ row }) => (
          <span className="flex justify-end gap-1">
            {row.original.meetLink && (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Entrar no Meet"
                nativeButton={false}
                render={<a href={row.original.meetLink} {...external} />}
              >
                <Video className="h-4 w-4" />
              </Button>
            )}
            {row.original.htmlLink && (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Abrir no Google Agenda"
                nativeButton={false}
                render={<a href={row.original.htmlLink} {...external} />}
              >
                <ExternalLink className="h-4 w-4" />
              </Button>
            )}
          </span>
        ),
      },
    ],
    []
  )

  return (
    <>
      <PageHeader
        title={`Reuniões · ${client.name}`}
        description="Reuniões ligadas a este cliente que a sua conta Google consegue ver"
      >
        <Button variant="outline" nativeButton={false} render={<Link href="/registry/clients" />}>
          <ArrowLeft className="mr-2 h-4 w-4" /> Clientes
        </Button>
      </PageHeader>

      {needsConnection ? (
        <div className="flex flex-col items-center gap-4 py-12 text-center">
          <p className="text-sm text-muted-foreground">{first.error?.message}</p>
          <ConnectButton />
        </div>
      ) : (
        <>
          {first.error && (
            <div
              role="alert"
              className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-destructive/50 p-3 text-sm"
            >
              <span className="min-w-0 flex-1">{first.error.message}</span>
              <Button size="sm" variant="outline" onClick={first.reload}>
                Tentar de novo
              </Button>
            </div>
          )}
          <DataTable
            columns={columns}
            data={items}
            loading={first.loading}
            pageSize={25}
            searchable={false}
            emptyMessage="Nenhuma reunião ligada a este cliente. Ligue uma pelo detalhe do evento na Agenda."
            footer={
              cursor ? (
                <Button variant="outline" onClick={() => void loadMore()} disabled={loadingMore}>
                  {loadingMore && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Carregar mais
                </Button>
              ) : undefined
            }
          />
        </>
      )}
    </>
  )
}
