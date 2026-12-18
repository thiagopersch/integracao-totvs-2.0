"use client"

import { useEffect, useState } from "react"
import { getCrmEventLog } from "@/actions/rubeus-crm"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { formatContent, type ContentBlock } from "@/lib/rubeus-crm/format-content"
import { formatMoment } from "@/lib/rubeus-crm/format"
import type { CrmEvent, CrmEventLog } from "@/lib/rubeus-crm/types"

interface Props {
  event: CrmEvent
  clientId: string
  channelId: string | null
  credentialId: string | null
  onClose: () => void
}

function Json({ json }: { json: string }) {
  return <pre className="max-h-96 overflow-auto rounded-md border bg-muted/40 p-3 text-xs leading-relaxed">{json}</pre>
}

function Blocks({ blocks }: { blocks: ContentBlock[] }) {
  return (
    <div className="space-y-3">
      {blocks.map((b, i) =>
        b.kind === "pair" ? (
          <div key={i}>
            <div className="text-xs text-muted-foreground">{b.label}</div>
            <div className="break-words text-sm">{/^https?:\/\/\S+$/.test(b.value) ? <a href={b.value} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{b.value}</a> : b.value}</div>
          </div>
        ) : b.kind === "json" ? (
          <div key={i}>
            {b.label && <div className="mb-1 text-xs text-muted-foreground">{b.label}</div>}
            <Json json={b.json} />
          </div>
        ) : (
          <p key={i} className="whitespace-pre-wrap break-words text-sm">
            {b.text}
          </p>
        )
      )}
    </div>
  )
}

/** One event in a readable form: its description formatted and, on request, the raw call the CRM kept. */
export function CrmEventContentDialog({ event, clientId, channelId, credentialId, onClose }: Props) {
  const blocks = formatContent(event.descricao)
  const canLoadLog = event.temLog && !!credentialId
  const [log, setLog] = useState<CrmEventLog | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Only events without a description of their own fetch the log automatically (one request per opening).
  const auto = canLoadLog && blocks.length === 0
  const [loadLog, setLoadLog] = useState(auto)

  useEffect(() => {
    if (!loadLog || !credentialId) return
    let alive = true
    void getCrmEventLog({ clientId, channelId, credentialId, eventId: event.id, tipo: event.tipo ?? "" }).then((res) => {
      if (!alive) return
      if (res.success) setLog(res.log)
      else setError(res.error)
    })
    return () => {
      alive = false
    }
  }, [loadLog, clientId, channelId, credentialId, event.id, event.tipo])

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} dirty={false}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{event.tipo ?? "Evento"}</DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-5">
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-muted-foreground">Momento</dt>
              <dd>{formatMoment(event.momento) ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Origem</dt>
              <dd>{event.origem ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Registro</dt>
              <dd>{event.registroId ?? "—"}</dd>
            </div>
          </dl>
          {(event.tituloPagina || event.linkPagina) && (
            <div className="text-sm">
              <div className="text-xs text-muted-foreground">Página</div>
              {event.tituloPagina}
              {event.linkPagina && (
                <a href={event.linkPagina} target="_blank" rel="noopener noreferrer" className="block break-all underline underline-offset-2">
                  {event.linkPagina}
                </a>
              )}
            </div>
          )}
          {blocks.length > 0 && (
            <section>
              <h3 className="mb-3 font-heading text-sm font-semibold">Descrição</h3>
              <Blocks blocks={blocks} />
            </section>
          )}
          {canLoadLog && !loadLog && (
            <Button variant="outline" size="sm" onClick={() => setLoadLog(true)}>
              Ver dados recebidos e resultado
            </Button>
          )}
          {loadLog && !log && !error && <Skeleton className="h-32 w-full" />}
          {error && <p className="text-sm text-destructive">{error}</p>}
          {log && (
            <>
              {log.received && (
                <section>
                  <h3 className="mb-2 font-heading text-sm font-semibold">Dados recebidos pelo CRM</h3>
                  <Json json={log.received} />
                </section>
              )}
              {log.result && (
                <section>
                  <h3 className="mb-2 font-heading text-sm font-semibold">Resultado gravado</h3>
                  <Json json={log.result} />
                </section>
              )}
            </>
          )}
          {blocks.length === 0 && !canLoadLog && !event.tituloPagina && <p className="text-sm text-muted-foreground">Este evento não traz descrição.</p>}
          <div className="flex justify-end">
            <Button variant="outline" onClick={onClose}>
              Fechar
            </Button>
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}
