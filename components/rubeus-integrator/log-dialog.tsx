"use client"

import { useState } from "react"
import { Download, Loader2 } from "lucide-react"
import { CodeEditor } from "@/components/shared/code-editor"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { downloadBlob } from "@/lib/ps-docs/download-utils"
import { formatCreatedAt, methodLabel, readPayload } from "@/lib/rubeus-integrator/format"
import type { IntegratorLogRow } from "@/lib/rubeus-integrator/types"
import { toast } from "@/lib/toast"
import { isRubeusFileUrl } from "@/schemas/rubeus-logs.schema"

function Info({ label, value, className }: { label: string; value: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-0.5 break-all text-sm">{value}</div>
    </div>
  )
}

function PayloadPanel({ title, value, resetKey }: { title: string; value: string | null; resetKey: number }) {
  const payload = readPayload(value)
  return (
    <section className="min-w-0 space-y-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      {payload.kind === "empty" ? (
        <p className="text-sm text-muted-foreground">Consulta TOTVS — sem conteúdo registrado.</p>
      ) : (
        <CodeEditor
          value={payload.text}
          language="json"
          theme="one"
          readOnly
          wrap
          resetKey={resetKey}
          minHeight="240px"
          className="[&_.cm-editor]:max-h-[55vh]"
        />
      )}
    </section>
  )
}

/** Older logs live in a file of Rubeus' bucket: the row only holds its address. */
function RotatedFile({ url, id }: { url: string; id: number }) {
  const [downloading, setDownloading] = useState(false)

  async function download() {
    setDownloading(true)
    const fileName = `log-integrador-${id}.txt`
    try {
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
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-4">
      <span className="text-sm">O conteúdo deste log foi movido pela Rubeus para um arquivo.</span>
      <Button variant="outline" onClick={() => void download()} disabled={downloading}>
        {downloading ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Baixar arquivo
      </Button>
    </div>
  )
}

export function IntegratorLogDialog({ log, onClose }: { log: IntegratorLogRow | null; onClose: () => void }) {
  const isFile = !!log && isRubeusFileUrl(log.uri)

  return (
    <Dialog open={!!log} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="fullscreen">
        <DialogHeader>
          <DialogTitle className="text-lg">Log {log?.id}</DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-4 pb-6">
          {log && (
            <>
              <div className="grid grid-cols-1 gap-4 rounded-md border p-4 md:grid-cols-3">
                <Info label="SQL" value={log.sentence || "-"} />
                <Info label="Método" value={isFile ? "Arquivo de log" : methodLabel(log.uri)} />
                <Info label="Data" value={formatCreatedAt(log.created_at)} />
                {!isFile && <Info label="Endereço" value={log.uri || "-"} className="md:col-span-3" />}
              </div>
              {isFile ? (
                <RotatedFile key={log.id} url={log.uri} id={log.id} />
              ) : (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <PayloadPanel title="Request" value={log.request} resetKey={log.id} />
                  <PayloadPanel title="Response" value={log.response} resetKey={log.id} />
                </div>
              )}
            </>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}
