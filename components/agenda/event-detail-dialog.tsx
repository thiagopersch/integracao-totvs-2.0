"use client"

import { useState } from "react"
import { ClipboardPlus,
  AlignLeft,
  Building2,
  CircleCheck,
  CircleHelp,
  CircleX,
  Circle,
  ExternalLink,
  MapPin,
  Paperclip,
  Pencil,
  Repeat,
  Trash2,
  Users,
  Video,
} from "lucide-react"
import { useRouter } from "next/navigation"
import { intervalDraft, saveDemandDraft } from "@/lib/demand-draft"
import { deleteAgendaEvent, respondAgendaEvent, setAgendaEventClient } from "@/actions/agenda"
import { AsyncAutocomplete } from "@/components/ui/async-autocomplete"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { useHasPermission } from "@/hooks/use-permissions"
import { EVENT_TYPE_LABELS, RESPONSE_LABELS, type AgendaEvent } from "@/lib/agenda/events"
import { describeRecurrence } from "@/lib/agenda/recurrence"
import type { ResponseStatus } from "@/lib/google-calendar/types"
import { toast } from "@/lib/toast"
import type { EventDetail } from "@/services/agenda.service"
import { agendaFetch, useAgendaData } from "./agenda-api"
import { ChangeOptionsDialog, type ChangeRequest } from "./change-options-dialog"
import type { FormTarget } from "./event-form-dialog"
import { eventTitle, whenLabel } from "./event-labels"

const RESPONSE_ICON: Record<ResponseStatus, React.ReactNode> = {
  accepted: <CircleCheck className="size-4 shrink-0 text-green-600" />,
  declined: <CircleX className="size-4 shrink-0 text-destructive" />,
  tentative: <CircleHelp className="size-4 shrink-0 text-amber-500" />,
  needsAction: <Circle className="size-4 shrink-0 text-muted-foreground" />,
}

const ANSWERS = [
  { response: "accepted", label: "Aceitar" },
  { response: "tentative", label: "Talvez" },
  { response: "declined", label: "Recusar" },
] as const

const Row = ({ icon: Icon, children }: { icon: typeof MapPin; children: React.ReactNode }) => (
  <div className="flex gap-3">
    <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
    <div className="min-w-0 flex-1 break-words">{children}</div>
  </div>
)

const external = { target: "_blank", rel: "noopener noreferrer" }

/** Mount it only while open (with a `key` per event). */
export function EventDetailDialog({
  event,
  own,
  calendarName,
  onClose,
  onEdit,
  onChanged,
}: {
  event: AgendaEvent
  /** The event is on the signed-in person's own calendar: only then can they answer it. */
  own: boolean
  calendarName: string
  onClose: () => void
  onEdit: (target: FormTarget) => void
  onChanged: () => void
}) {
  const ref = { calendarId: event.calendarId, eventId: event.id }
  const detail = useAgendaData(`${event.calendarId}:${event.id}`, (signal) =>
    agendaFetch<EventDetail>("event", ref, signal)
  )
  const canUpdate = useHasPermission("agenda", "update")
  const canDelete = useHasPermission("agenda", "delete")
  const canSeeClients = useHasPermission("clients", "read")
  const canLogDemand = useHasPermission("demands", "create")
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [ask, setAsk] = useState<ChangeRequest | null>(null)
  const [wholeSeries, setWholeSeries] = useState(false)

  const data = detail.data
  // The list row is enough to show the event while the detail loads.
  const shown = data?.event ?? event
  const recurring = data?.recurring ?? !!event.recurringEventId
  const guests = shown.attendees

  /** Opens a new demand filled with this meeting (all-day events give only the day). */
  function logAsDemand() {
    saveDemandDraft({
      name: shown.title.slice(0, 200),
      description: shown.description.replace(/<[^>]+>/g, " ").trim().slice(0, 2000) || shown.title,
      clientId: data?.client?.id,
      ...(shown.allDay ? { date: shown.start, endDate: shown.start } : intervalDraft(new Date(shown.start), new Date(shown.end))),
    })
    router.push("/operations/demands")
  }

  async function run(
    action: () => Promise<{ success: true } | { success: false; error: string; code?: string }>,
    done: string
  ) {
    setBusy(true)
    const result = await action()
    setBusy(false)
    if (!result.success) {
      toast.error(result.error)
      if (result.code === "CONFLICT") {
        detail.reload()
        onChanged()
      }
      return false
    }
    toast.success(done)
    onChanged()
    return true
  }

  const respond = async (response: (typeof ANSWERS)[number]["response"]) => {
    const ok = await run(
      () => respondAgendaEvent({ ...ref, scope: recurring && wholeSeries ? "all" : "this", response }),
      "Resposta enviada"
    )
    if (ok) detail.reload()
  }

  const askDelete = () => {
    if (!data) return
    setAsk({
      kind: "delete",
      recurring,
      allowThis: true,
      guests: guests.some((guest) => !guest.self),
      confirm: async (scope, sendUpdates) => {
        const ok = await run(
          () => deleteAgendaEvent({ ...ref, etag: data.event.etag, scope, sendUpdates }),
          "Evento excluído"
        )
        setAsk(null)
        if (ok) onClose()
      },
    })
  }

  const setClient = async (clientId: string | null) => {
    const ok = await run(
      () => setAgendaEventClient({ ...ref, clientId }),
      clientId ? "Cliente ligado" : "Cliente removido"
    )
    if (ok) detail.reload()
  }

  return (
    <>
      <Dialog open dirty={false} onOpenChange={(open) => !open && !busy && onClose()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="leading-snug break-words">{eventTitle(shown)}</DialogTitle>
            <p className="text-sm text-muted-foreground">
              {whenLabel(shown)} · {calendarName}
              {shown.eventType !== "default" && ` · ${EVENT_TYPE_LABELS[shown.eventType]}`}
            </p>
          </DialogHeader>
          <DialogBody>
            {shown.meetLink && (
              <Button nativeButton={false} render={<a href={shown.meetLink} {...external} />}>
                <Video className="mr-2 h-4 w-4" /> Entrar com Google Meet
              </Button>
            )}
            {recurring && (
              <Row icon={Repeat}>{data ? describeRecurrence(data.form.recurrence) : "Evento recorrente"}</Row>
            )}
            {shown.location && <Row icon={MapPin}>{shown.location}</Row>}
            {shown.description && (
              <Row icon={AlignLeft}>
                <p className="whitespace-pre-wrap">{shown.description}</p>
              </Row>
            )}
            {guests.length > 0 && (
              <Row icon={Users}>
                <p className="mb-1 font-medium">
                  {guests.length} convidado(s) · {guests.filter((g) => g.response === "accepted").length} aceitaram
                </p>
                <ul className="max-h-56 space-y-1 overflow-y-auto">
                  {guests.map((guest) => (
                    <li key={guest.email} className="flex items-center gap-2">
                      {RESPONSE_ICON[guest.response]}
                      <span className="min-w-0 truncate" title={guest.email}>
                        {guest.name || guest.email}
                      </span>
                      <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                        {guest.organizer ? "Organizador · " : guest.optional ? "Opcional · " : ""}
                        {RESPONSE_LABELS[guest.response]}
                      </span>
                    </li>
                  ))}
                </ul>
              </Row>
            )}
            {shown.attachments.length > 0 && (
              <Row icon={Paperclip}>
                <ul>
                  {shown.attachments.map((file) => (
                    <li key={file.url}>
                      <a href={file.url} {...external} className="text-primary hover:underline">
                        {file.title}
                      </a>
                    </li>
                  ))}
                </ul>
              </Row>
            )}

            {detail.loading && <Skeleton className="h-10 w-full" />}
            {detail.error && <p className="text-sm text-destructive">{detail.error.message}</p>}
            {data && canSeeClients && shown.icalUid && (
              <Row icon={Building2}>
                {data.clientHidden ? (
                  <p className="text-muted-foreground">Ligado a um cliente fora do seu acesso.</p>
                ) : canUpdate ? (
                  <Field>
                    <FieldLabel htmlFor="eventClient">Cliente</FieldLabel>
                    <AsyncAutocomplete
                      id="eventClient"
                      entity="clients"
                      // Not disabled while saving: MUI blurs a focused field during render when it becomes disabled.
                      value={data.client?.id ?? null}
                      onValueChange={(id) => void setClient(id || null)}
                    />
                  </Field>
                ) : (
                  <p>{data.client?.name ?? "Sem cliente"}</p>
                )}
              </Row>
            )}

            {own && canUpdate && shown.myResponse && (
              <div className="space-y-2 rounded-lg bg-muted p-3">
                <p className="text-sm font-medium">Você vai?</p>
                <div className="flex flex-wrap gap-2">
                  {ANSWERS.map((answer) => (
                    <Button
                      key={answer.response}
                      size="sm"
                      variant={shown.myResponse === answer.response ? "default" : "outline"}
                      aria-pressed={shown.myResponse === answer.response}
                      disabled={busy}
                      onClick={() => void respond(answer.response)}
                    >
                      {answer.label}
                    </Button>
                  ))}
                </div>
                {recurring && (
                  <div className="flex items-center gap-2">
                    <Switch id="wholeSeries" size="sm" checked={wholeSeries} onCheckedChange={setWholeSeries} />
                    <Label htmlFor="wholeSeries">Responder pela série inteira</Label>
                  </div>
                )}
              </div>
            )}
          </DialogBody>
          <DialogFooter>
            {shown.htmlLink && (
              <Button variant="ghost" nativeButton={false} render={<a href={shown.htmlLink} {...external} />}>
                <ExternalLink className="mr-2 h-4 w-4" /> Google Agenda
              </Button>
            )}
            {canLogDemand && (
              <Button variant="outline" disabled={!data || busy} onClick={logAsDemand}>
                <ClipboardPlus className="mr-2 h-4 w-4" /> Lançar demanda
              </Button>
            )}
            {canDelete && shown.canEdit && (
              <Button variant="outline" disabled={!data || busy} onClick={askDelete}>
                <Trash2 className="mr-2 h-4 w-4" /> Excluir
              </Button>
            )}
            {canUpdate && shown.canEdit && (
              <Button
                disabled={!data || busy}
                onClick={() =>
                  data &&
                  onEdit({
                    calendarId: event.calendarId,
                    form: data.form,
                    editing: { eventId: event.id, etag: data.event.etag, recurring: data.recurring },
                  })
                }
              >
                <Pencil className="mr-2 h-4 w-4" /> Editar
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ChangeOptionsDialog request={ask} busy={busy} onClose={() => setAsk(null)} />
    </>
  )
}
