"use client"

import { useEffect, useRef, useState } from "react"
import { AlertTriangle, Copy, Download, FileText, Loader2 } from "lucide-react"
import { fetchRubeusLogDetail } from "@/actions/integrations/rubeus-logs"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import type { PsCredentials } from "@/lib/ps-docs/credential"
import { downloadBlob } from "@/lib/ps-docs/download-utils"
import { dash, formatDurationSeconds, formatLogDate, formatPayload, isDownloadUrl, isErrorLog, logTypeLabel } from "@/lib/rubeus-logs/format"
import type { RubeusLogDetail, RubeusLogRow } from "@/lib/rubeus-logs/types"
import { toast } from "@/lib/toast"

interface LogDetailDialogProps {
  /** Row clicked in the table — `null` closes the dialog. */
  row: RubeusLogRow | null
  credentials: PsCredentials | null
  onOpenChange: (open: boolean) => void
  /** Detail already stored for the client — shown without calling Rubeus (no cookie needed). */
  storedDetail?: RubeusLogDetail | null
  /** Called with a freshly fetched detail (e.g. to store it for the client). */
  onDetailLoaded?: (detail: RubeusLogDetail) => void
  /** Loads the stored detail on demand when there is no Rubeus session (share links). Resolves `null` when none is saved. */
  loadDetail?: (row: RubeusLogRow) => Promise<RubeusLogDetail | null>
  /** `false` hides "Baixar arquivo" (the download route needs an app session). Default `true`. */
  allowFileDownload?: boolean
}

type DetailState = { status: "loading" } | { status: "error"; error: string } | { status: "done"; log: RubeusLogDetail }

function InfoItem({ label, value, className }: { label: string; value: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-0.5 break-words text-sm">{value}</div>
    </div>
  )
}

async function downloadLogFile(url: string, fileName: string) {
  const res = await fetch("/api/rubeus-logs/file", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, fileName }),
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(body?.error ?? `Falha no download (HTTP ${res.status})`)
  }
  downloadBlob(await res.blob(), fileName)
}

function PayloadSection({
  value,
  label,
  fileLabel,
  fileName,
  allowFileDownload,
  stored,
}: {
  value: string | null
  label: string
  fileLabel: string
  fileName: string
  allowFileDownload: boolean
  /** Set when the content came from the app's storage instead of a Rubeus link. */
  stored?: { fromFile?: boolean; truncated?: boolean; purged?: boolean }
}) {
  const [downloading, setDownloading] = useState(false)
  const isFile = isDownloadUrl(value)
  const payload = isFile ? null : formatPayload(value)

  async function handleDownload() {
    if (!value) return
    setDownloading(true)
    try {
      await downloadLogFile(value.trim(), fileName)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setDownloading(false)
    }
  }

  async function handleCopy() {
    if (!payload) return
    try {
      await navigator.clipboard.writeText(payload.kind === "empty" ? "" : payload.text)
      toast.success(`${label} copiados`)
    } catch {
      toast.error("Não foi possível copiar para a área de transferência")
    }
  }

  return (
    <AccordionItem value={label} className="rounded-md border bg-card shadow-md">
      <AccordionTrigger className="px-4 text-base font-semibold">{label}</AccordionTrigger>
      <AccordionContent className="px-4 pb-2">
        {stored?.purged ? (
          <p className="text-muted-foreground">Conteúdo removido após o prazo de retenção.</p>
        ) : stored?.fromFile && !allowFileDownload ? (
          <p className="text-muted-foreground">Arquivo disponível apenas no painel interno.</p>
        ) : isFile ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <FileText className="size-8 text-muted-foreground" />
              <span>{fileLabel}</span>
            </div>
            {allowFileDownload ? (
              <Button variant="outline" onClick={handleDownload} disabled={downloading}>
                {downloading ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Baixar arquivo
              </Button>
            ) : (
              <span className="text-xs text-muted-foreground">Arquivo disponível apenas no painel interno</span>
            )}
          </div>
        ) : payload?.kind === "empty" ? (
          <p className="text-muted-foreground">{payload.text}</p>
        ) : (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-end gap-2">
              {stored?.truncated && <span className="mr-auto text-xs text-muted-foreground">Conteúdo cortado no limite de 2 MB.</span>}
              {stored?.fromFile && value && (
                <Button variant="outline" size="sm" onClick={() => downloadBlob(new Blob([value], { type: "text/plain;charset=utf-8" }), fileName)}>
                  <Download className="size-4" /> Baixar arquivo
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={handleCopy}>
                <Copy className="size-4" /> Copiar
              </Button>
            </div>
            <pre className="max-h-96 overflow-auto rounded-md bg-muted p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words">{payload?.text}</pre>
          </div>
        )}
      </AccordionContent>
    </AccordionItem>
  )
}

/** "Log {id}" dialog: identification, log data and the sent/returned payloads (formatted or as a .txt download). */
export function LogDetailDialog({ row, credentials, onOpenChange, storedDetail, onDetailLoaded, loadDetail, allowFileDownload = true }: LogDetailDialogProps) {
  // Result tagged with the log it belongs to: a different (or no) id means the clicked log is still loading.
  const [fetched, setFetched] = useState<{ id: number; state: DetailState } | null>(null)

  const hasStored = !!row && storedDetail?.id === row.id
  const loadedRef = useRef(onDetailLoaded)
  const loaderRef = useRef(loadDetail)
  const canLoad = !!loadDetail
  useEffect(() => {
    loadedRef.current = onDetailLoaded
    loaderRef.current = loadDetail
  })

  useEffect(() => {
    if (!row || hasStored) return
    let cancelled = false
    const id = row.id
    // Share links: the saved detail comes from the link's own route (no Rubeus, no cookie).
    if (canLoad) {
      loaderRef
        .current?.(row)
        .then((log) =>
          cancelled
            ? undefined
            : setFetched({
                id,
                state: log ? { status: "done", log } : { status: "error", error: "O detalhe deste log não foi salvo." },
              })
        )
        .catch((e: Error) => !cancelled && setFetched({ id, state: { status: "error", error: e.message } }))
      return () => {
        cancelled = true
      }
    }
    if (!row.categories_id || !credentials) return
    fetchRubeusLogDetail({ credentials, categoriesId: row.categories_id, id })
      .then((res) => {
        if (cancelled) return
        setFetched({ id, state: res.success ? { status: "done", log: res.log } : { status: "error", error: res.error } })
        if (res.success) loadedRef.current?.(res.log)
      })
      .catch((e: Error) => !cancelled && setFetched({ id, state: { status: "error", error: e.message } }))
    return () => {
      cancelled = true
    }
  }, [row, credentials, hasStored, canLoad])

  const state: DetailState = !row
    ? { status: "loading" }
    : hasStored
      ? { status: "done", log: storedDetail! }
      : !row.categories_id && !canLoad
        ? { status: "error", error: "Este log não informa a categoria — não é possível abrir os detalhes." }
        : !credentials && !canLoad
          ? { status: "error", error: "O detalhe deste log ainda não foi salvo — acesse o cliente na Rubeus e busque os logs novamente para carregá-lo." }
          : fetched?.id === row.id
            ? fetched.state
            : { status: "loading" }
  const log = state.status === "done" ? state.log : null

  return (
    <Dialog open={!!row} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            Log {row?.id}
            {row && <Badge variant={isErrorLog(row.log_type_id) ? "destructive" : "secondary"}>{logTypeLabel(row.log_type_id)}</Badge>}
          </DialogTitle>
        </DialogHeader>
        <DialogBody className="pb-6">
          {state.status === "loading" && (
            <div className="space-y-4">
              <Skeleton className="h-40 w-full" />
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          )}

          {state.status === "error" && (
            <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-destructive">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>{state.error}</span>
            </div>
          )}

          {log && row && (
            <Accordion multiple defaultValue={["identificacao", "dados", "Dados enviados", "Dados retornados"]} className="space-y-4">
              <AccordionItem value="identificacao" className="rounded-md border bg-card shadow-md">
                <AccordionTrigger className="px-4 text-base font-semibold">Identificação</AccordionTrigger>
                <AccordionContent className="grid grid-cols-1 gap-4 px-4 pb-2 md:grid-cols-3">
                  <InfoItem label="Candidato" value={dash(log.person_name ?? row.person_name)} />
                  <InfoItem label="Categoria" value={dash(log.categories_title ?? row.categories_title)} />
                  <InfoItem label="Portal" value={dash(log.portal_title ?? row.portal_title)} />
                  <InfoItem label="PS" value={dash(log.selective_process_title ?? row.selective_process_title)} className="md:col-span-3" />
                  <InfoItem label="Etapa" value={dash(log.stage_title)} />
                  <InfoItem label="Passo" value={dash(log.step_title)} />
                  <InfoItem label="Localização" value={dash(log.log_location_title)} />
                </AccordionContent>
              </AccordionItem>

              <AccordionItem value="dados" className="rounded-md border bg-card shadow-md">
                <AccordionTrigger className="px-4 text-base font-semibold">Dados do log</AccordionTrigger>
                <AccordionContent className="space-y-4 px-4 pb-2">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
                    <InfoItem label="ID" value={log.id} />
                    <InfoItem label="Criado em" value={formatLogDate(log.created_at)} />
                    <InfoItem label="Descrição" value={dash(log.description)} />
                    <InfoItem label="Duração" value={formatDurationSeconds(log.duration)} />
                  </div>
                  <div className="grid grid-cols-1 gap-4 border-t pt-4 md:grid-cols-4">
                    <InfoItem label="Tipo" value={logTypeLabel(row.log_type_id)} />
                    <InfoItem label="Última alteração" value={log.updated_at && log.updated_at !== log.created_at ? formatLogDate(log.updated_at) : "-"} />
                    <InfoItem label="Usuário" value={dash(log.user_name)} />
                    <InfoItem label="Observação" value={dash(log.observation)} />
                  </div>
                </AccordionContent>
              </AccordionItem>

              <div className="pt-2 text-sm font-medium text-muted-foreground">Detalhes</div>
              <PayloadSection value={log.sent} label="Dados enviados" fileLabel="Detalhes do envio" fileName={`log-${log.id}-enviado.txt`} allowFileDownload={allowFileDownload} stored={{ fromFile: log.sent_from_file, truncated: log.sent_truncated, purged: log.purged }} />
              <PayloadSection value={log.result} label="Dados retornados" fileLabel="Detalhes do retorno" fileName={`log-${log.id}-retornado.txt`} allowFileDownload={allowFileDownload} stored={{ fromFile: log.result_from_file, truncated: log.result_truncated, purged: log.purged }} />
            </Accordion>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}
