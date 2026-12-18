"use client"

import { useMemo, useState } from "react"
import { ChevronDown, ChevronRight, Eye } from "lucide-react"
import { listCrmContactEvents } from "@/actions/rubeus-crm"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { formatMinutes, formatMoment } from "@/lib/rubeus-crm/format"
import { isRichContent, plainPreview } from "@/lib/rubeus-crm/format-content"
import { groupEventsByProcess } from "@/lib/rubeus-crm/group-events"
import { countOpportunities, groupByProcess } from "@/lib/rubeus-crm/group-opportunities"
import type { CrmEvent, CrmOpportunity, CrmProcess } from "@/lib/rubeus-crm/types"
import { CrmEventContentDialog } from "./crm-event-content-dialog"
import { CrmRegistroDetail } from "./crm-registro-detail"

interface Props {
  clientId: string
  contactId: string
  channelId: string | null
  credentialId: string | null
  opportunities: CrmOpportunity[]
  processes: CrmProcess[] | null
}

const dash = (v: string | null | undefined) => v || "—"

/** One registro: a summary line that expands into everything `Oportunidade/dados` has (one request, on expand). */
function RegistroCard({ o, defaultOpen, ...ctx }: { o: CrmOpportunity; defaultOpen: boolean; clientId: string; channelId: string | null; credentialId: string | null }) {
  const [open, setOpen] = useState(defaultOpen)
  const Icon = open ? ChevronDown : ChevronRight
  return (
    <div className="rounded-md border">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full flex-wrap items-center gap-2 p-3 text-left hover:bg-muted/40" aria-expanded={open}>
        <Icon className="h-4 w-4 shrink-0" />
        <span className="font-medium">{o.curso ?? `Registro ${o.id}`}</span>
        {o.etapa && <Badge variant="secondary">{o.etapa}</Badge>}
        {o.status && <Badge variant="outline">{o.status}</Badge>}
        <span className="ml-auto text-xs text-muted-foreground">
          #{o.id}
          {o.minutosEtapa != null && ` · na etapa há ${formatMinutes(o.minutosEtapa)}`}
        </span>
      </button>
      {open && (
        <div className="border-t p-4">
          <CrmRegistroDetail {...ctx} registroId={o.id} />
        </div>
      )}
    </div>
  )
}

function EventsTable({ events, onView }: { events: CrmEvent[]; onView: (e: CrmEvent) => void }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Momento</TableHead>
          <TableHead>Tipo</TableHead>
          <TableHead>Origem</TableHead>
          <TableHead>Descrição</TableHead>
          <TableHead className="w-12" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {events.map((e, i) => {
          const rich = isRichContent(e.descricao) || e.temLog || !!e.linkPagina
          return (
            <TableRow key={`${e.id}-${i}`}>
              <TableCell className="whitespace-nowrap">{dash(formatMoment(e.momento))}</TableCell>
              <TableCell>{dash(e.tipo)}</TableCell>
              <TableCell>{dash(e.origem)}</TableCell>
              <TableCell className="max-w-96 truncate" title={plainPreview(e.descricao, 300) || e.tituloPagina || undefined}>
                {plainPreview(e.descricao) || dash(e.tituloPagina)}
              </TableCell>
              <TableCell>
                {rich && (
                  <Button variant="ghost" size="icon" aria-label="Ver conteúdo do evento" onClick={() => onView(e)}>
                    <Eye className="h-4 w-4" />
                  </Button>
                )}
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}

/** "Registros": the contact's opportunities and event history, each split by process. */
export function CrmRegistrosSection({ clientId, contactId, channelId, credentialId, opportunities, processes }: Props) {
  const oppGroups = useMemo(() => groupByProcess(opportunities, processes ?? undefined), [opportunities, processes])
  const total = countOpportunities(oppGroups)
  const [events, setEvents] = useState<CrmEvent[] | null>(null)
  const [eventsError, setEventsError] = useState<string | null>(null)
  const [loadingEvents, setLoadingEvents] = useState(false)
  const [viewing, setViewing] = useState<CrmEvent | null>(null)
  const eventGroups = useMemo(() => (events ? groupEventsByProcess(events, opportunities, processes ?? []) : []), [events, opportunities, processes])

  // One request, only when the user opens the tab (and only with a Rubeus account).
  function onSection(value: string) {
    if (value !== "events" || events || loadingEvents || !credentialId) return
    setLoadingEvents(true)
    setEventsError(null)
    void listCrmContactEvents({ clientId, channelId, contactId, credentialId }).then((res) => {
      if (res.success) setEvents(res.events)
      else setEventsError(res.error)
      setLoadingEvents(false)
    })
  }

  const ctx = { clientId, channelId, credentialId }
  return (
    <section aria-label="Registros" className="space-y-3">
      <h2 className="font-heading text-lg font-semibold">Registros</h2>
      <Tabs defaultValue="opportunities" onValueChange={onSection as (v: never) => void}>
        <TabsList>
          <TabsTrigger value="opportunities">Oportunidades ({total})</TabsTrigger>
          <TabsTrigger value="events">Histórico de eventos{events ? ` (${events.length})` : ""}</TabsTrigger>
        </TabsList>

        <TabsContent value="opportunities" className="pt-3">
          {processes === null && oppGroups.length > 0 && <p className="mb-3 text-xs text-muted-foreground">Permissões por processo não verificadas (sem conta Rubeus): mostrando todos os processos do contato.</p>}
          {oppGroups.length === 0 ? (
            <p className="text-sm text-muted-foreground">Este contato não tem registros{processes ? " nos processos que a conta pode ver" : ""}.</p>
          ) : (
            <Tabs defaultValue={oppGroups[0].id}>
              <TabsList className="flex-wrap">
                {oppGroups.map((g) => (
                  <TabsTrigger key={g.id} value={g.id}>
                    {g.nome} ({g.opportunities.length})
                  </TabsTrigger>
                ))}
              </TabsList>
              {oppGroups.map((g) => (
                <TabsContent key={g.id} value={g.id} className="space-y-3 pt-3">
                  {g.opportunities.map((o, i) => (
                    <RegistroCard key={o.id} o={o} defaultOpen={i === 0} {...ctx} />
                  ))}
                </TabsContent>
              ))}
            </Tabs>
          )}
        </TabsContent>

        <TabsContent value="events" className="space-y-3 pt-3">
          {!credentialId && <p className="text-sm text-muted-foreground">O histórico de eventos não existe na API pública: escolha uma conta Rubeus no topo da página.</p>}
          {loadingEvents && <Skeleton className="h-40 w-full" />}
          {eventsError && <p className="text-sm text-destructive">{eventsError}</p>}
          {events && eventGroups.length === 0 && <p className="text-sm text-muted-foreground">Nenhum evento retornado.</p>}
          {events && eventGroups.length > 0 && (
            <Tabs defaultValue={eventGroups[0].id}>
              <TabsList className="flex-wrap">
                {eventGroups.map((g) => (
                  <TabsTrigger key={g.id} value={g.id}>
                    {g.nome} ({g.events.length})
                  </TabsTrigger>
                ))}
              </TabsList>
              {eventGroups.map((g) => (
                <TabsContent key={g.id} value={g.id} className="pt-3">
                  <p className="mb-2 text-xs text-muted-foreground">Do mais antigo para o mais recente.</p>
                  <EventsTable events={g.events} onView={setViewing} />
                </TabsContent>
              ))}
            </Tabs>
          )}
        </TabsContent>
      </Tabs>

      {viewing && <CrmEventContentDialog key={viewing.id} event={viewing} {...ctx} onClose={() => setViewing(null)} />}
    </section>
  )
}
