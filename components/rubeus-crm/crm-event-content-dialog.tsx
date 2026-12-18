"use client"

import { useEffect, useState } from "react"
import { getCrmEventLog } from "@/actions/rubeus-crm"
import { CodeEditor } from "@/components/shared/code-editor"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { cacheGet, cacheSet } from "@/lib/rubeus-crm/client-cache"
import { formatContent, maskSecrets, type ContentBlock } from "@/lib/rubeus-crm/format-content"
import { formatMoment } from "@/lib/rubeus-crm/format"
import type { CrmEvent, CrmEventLog } from "@/lib/rubeus-crm/types"

interface Props {
  event: CrmEvent
  clientId: string
  channelId: string | null
  credentialId: string | null
  scope: string
  revision: number
  onClose: () => void
}

/** Read-only, colored (CodeMirror loads on demand), wrapped lines. */
function Code({ value, language, id }: { value: string; language: "json" | "html"; id: string }) {
  return <CodeEditor value={value} language={language} readOnly wrap toolbar={false} resetKey={id} minHeight="80px" />
}

function Blocks({ blocks, eventId }: { blocks: ContentBlock[]; eventId: string }) {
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
            <Code value={b.json} language="json" id={`${eventId}:${i}`} />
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

/** One event in a readable form: its description formatted (JSON colored) and the raw call the CRM kept — both cached 30 min. */
export function CrmEventContentDialog({ event, clientId, channelId, credentialId, scope, revision, onClose }: Props) {
  const blocks = formatContent(event.descricao)
  const canLoadLog = event.temLog && !!credentialId
  const [log, setLog] = useState<CrmEventLog | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showHtml, setShowHtml] = useState(false)
  // A log is read when the dialog opens only for events that have nothing else to show; otherwise on request.
  const [loadLog, setLoadLog] = useState(canLoadLog && blocks.length === 0)

  useEffect(() => {
    if (!loadLog || !credentialId) return
    let alive = true
    const key = `${scope}log:${event.id}`
    const hit = cacheGet<CrmEventLog>(key)
    if (hit) {
      void Promise.resolve().then(() => alive && setLog(hit))
      return () => {
        alive = false
      }
    }
    const read = async (revalidate: boolean) => {
      const res = await getCrmEventLog({ clientId, channelId, credentialId, eventId: event.id, tipo: event.tipo ?? "", revalidate })
      if (!res.success) throw new Error(res.error)
      cacheSet(key, res.log, async () => {
        await read(true)
      })
      return res.log
    }
    void read(false).then(
      (l) => alive && setLog(l),
      (e: Error) => alive && setError(e.message)
    )
    return () => {
      alive = false
    }
  }, [loadLog, clientId, channelId, credentialId, event.id, event.tipo, scope, revision])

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
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="font-heading text-sm font-semibold">Descrição</h3>
                {event.descricao && /<[a-z][\s\S]*>/i.test(event.descricao) && (
                  <Button variant="ghost" size="sm" onClick={() => setShowHtml((v) => !v)}>
                    {showHtml ? "Ver formatado" : "Ver HTML original"}
                  </Button>
                )}
              </div>
              {showHtml && event.descricao ? <Code value={maskSecrets(event.descricao)} language="html" id={`${event.id}:html`} /> : <Blocks blocks={blocks} eventId={event.id} />}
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
                  <Code value={log.received} language="json" id={`${event.id}:rec`} />
                </section>
              )}
              {log.result && (
                <section>
                  <h3 className="mb-2 font-heading text-sm font-semibold">Resultado gravado</h3>
                  <Code value={log.result} language="json" id={`${event.id}:res`} />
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
