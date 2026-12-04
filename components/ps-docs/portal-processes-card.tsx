"use client"

import type { ReactNode } from "react"
import Chip from "@mui/material/Chip"
import { AlertCircle, CheckCircle2, Download, FileCode, Loader2 } from "lucide-react"
import { CollapsibleCardHeader } from "@/components/shared/collapsible-card-header"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { docDocx, docStandaloneHtml } from "@/lib/ps-docs/doc-exports"
import { downloadBlob, slugify } from "@/lib/ps-docs/download-utils"
import { processRefKey } from "@/lib/ps-docs/process-selection"
import type { DocOptions, DocumentacaoPS, PortalProcessDocState, StyleConfig } from "@/lib/ps-docs/types"

/**
 * "Processos seletivos do portal" card of the portal mode (docs and logic trails): one accordion
 * entry per process with its status, rendered by `renderDoc` once the process has a document.
 */
export function PortalProcessesCard({
  processDocs,
  open,
  onToggle,
  controlsId,
  errorFallback,
  toolbar,
  renderDoc,
}: {
  processDocs: PortalProcessDocState[]
  open: boolean
  onToggle: () => void
  controlsId: string
  errorFallback: string
  toolbar?: ReactNode
  renderDoc: (doc: DocumentacaoPS, p: PortalProcessDocState) => ReactNode
}) {
  if (processDocs.length === 0) return null
  const severalPortals = new Set(processDocs.map((p) => p.ref.portal?.id)).size > 1
  return (
    <Card>
      <CollapsibleCardHeader
        title={`${severalPortals ? "Processos seletivos dos portais" : "Processos seletivos do portal"} (${processDocs.length})`}
        open={open}
        onToggle={onToggle}
        controlsId={controlsId}
        expandLabel="Expandir processos"
        collapseLabel="Recolher processos"
      />
      <CardContent id={controlsId} hidden={!open}>
        {toolbar}
        <Accordion defaultValue={[processRefKey(processDocs[0].ref)]}>
          {processDocs.map((p) => (
            <AccordionItem key={processRefKey(p.ref)} value={processRefKey(p.ref)}>
              <AccordionTrigger className="gap-1.5">
                <span className="flex flex-1 flex-wrap items-center gap-2">
                  <span>
                    {severalPortals && p.ref.portal ? `${p.ref.portal.title} · ` : ""}
                    {p.ref.identifier} | {p.ref.name}
                  </span>
                  <ProcessStatusChip doc={p} />
                </span>
              </AccordionTrigger>
              <AccordionContent>
                {p.status === "pending" && (
                  <div className="space-y-3">
                    <Skeleton className="h-6 w-1/3" />
                    <Skeleton className="h-40 w-full" />
                  </div>
                )}
                {p.status === "error" && <p className="text-sm text-destructive">{p.error ?? errorFallback}</p>}
                {p.doc && (
                  <div className="space-y-3">
                    {p.status === "loading" && p.progress && (
                      <div className="max-w-xs space-y-1">
                        <Progress value={(p.progress.done / Math.max(p.progress.total, 1)) * 100} />
                        <p className="text-xs text-muted-foreground">
                          {p.progress.done}/{p.progress.total} etapa(s) processada(s)
                        </p>
                      </div>
                    )}
                    {renderDoc(p.doc, p)}
                  </div>
                )}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </CardContent>
    </Card>
  )
}

/** "Todos os processos" exports of the portal mode: one .html (index grouped by process) and one
 *  .docx (a section per process) with every process that already has etapas. */
export function PortalProcessesExport({
  processDocs,
  portalName,
  style,
  options,
}: {
  processDocs: PortalProcessDocState[]
  portalName?: string
  style: StyleConfig
  options: DocOptions
}) {
  const ready = processDocs.flatMap((p) => (p.doc && p.doc.etapas.length > 0 ? [p.doc] : []))
  const stillRunning = processDocs.some((p) => p.status === "pending" || p.status === "loading")
  if (ready.length === 0) return null
  const base = portalName ? `portal-${slugify(portalName)}-processos` : "processos-seletivos"

  function handleHtml() {
    const html = docStandaloneHtml(ready, style, options, portalName ? `${portalName} — Documentação técnica` : undefined)
    downloadBlob(new Blob([html], { type: "text/html" }), `${base}.html`)
  }
  async function handleDocx() {
    downloadBlob(await docDocx(ready, style, options), `${base}.docx`)
  }

  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <span className="text-sm text-muted-foreground">
        Todos os processos ({ready.length}){stillRunning ? " — alguns ainda estão sendo gerados" : ""}:
      </span>
      <div className="flex-1" />
      <Button type="button" variant="outline" size="sm" onClick={handleHtml}>
        <FileCode className="h-4 w-4 mr-2" /> Baixar .html
      </Button>
      <Button type="button" variant="outline" size="sm" onClick={handleDocx}>
        <Download className="h-4 w-4 mr-2" /> Baixar .docx
      </Button>
    </div>
  )
}

/** Material status chip for one process of the "portal inteiro" list. */
function ProcessStatusChip({ doc }: { doc: PortalProcessDocState }) {
  switch (doc.status) {
    case "pending":
      return <Chip variant="outlined" label="Na fila" icon={<Loader2 className="h-3.5 w-3.5 animate-spin" />} />
    case "loading":
      return (
        <Chip
          color="info"
          variant="outlined"
          label={doc.progress ? `Gerando ${doc.progress.done}/${doc.progress.total}` : "Gerando"}
          icon={<Loader2 className="h-3.5 w-3.5 animate-spin" />}
        />
      )
    case "done":
      return <Chip color="success" label="Concluído" icon={<CheckCircle2 className="h-3.5 w-3.5" />} />
    case "error":
      return <Chip color="error" label="Erro" icon={<AlertCircle className="h-3.5 w-3.5" />} />
  }
}

/** Processes of a finished portal run, as stored in the history (no transient progress). */
export function settledProcessDocs(processDocs: PortalProcessDocState[]): PortalProcessDocState[] {
  return processDocs.map((p) => ({ ref: p.ref, status: p.status, doc: p.doc, warnings: p.warnings, error: p.error }))
}

export function portalRunSettled(processDocs: PortalProcessDocState[]) {
  return processDocs.length > 0 && processDocs.every((p) => p.status === "done" || p.status === "error")
}
