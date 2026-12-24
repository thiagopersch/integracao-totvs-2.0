"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Download, Loader2, Trash2, Upload } from "lucide-react"
import { addClientDocument, deleteClientDocument, listClientDocuments } from "@/actions/client-registry"
import { InsightsError } from "@/components/dashboard/insights/insight-parts"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { StatCardsSkeleton } from "@/components/shared/skeletons"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ATTACHMENT_EXTENSIONS, attachmentError } from "@/lib/demand-attachments"
import { toast } from "@/lib/toast"
import { formatDate } from "@/utils/format"
import type { TabProps } from "@/components/clients/dashboard/tabs"

type Data = Awaited<ReturnType<typeof listClientDocuments>>
type Document = Data["documents"][number]

const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`)

export function DocumentsTab({ clientId }: TabProps) {
  const [data, setData] = useState<Data | null>(null)
  const [failed, setFailed] = useState(false)
  const [sending, setSending] = useState(false)
  const [description, setDescription] = useState("")
  const [removing, setRemoving] = useState<Document | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const load = useCallback(() => {
    listClientDocuments(clientId)
      .then(setData)
      .catch(() => setFailed(true))
  }, [clientId])
  useEffect(load, [load])

  if (failed) return <InsightsError />
  if (!data) return <StatCardsSkeleton count={2} />

  async function send(file: File) {
    const invalid = attachmentError(file)
    if (invalid) return void toast.error(invalid)
    setSending(true)
    try {
      const form = new FormData()
      form.set("file", file)
      form.set("description", description)
      const result = await addClientDocument(clientId, form)
      if (!result.success) return void toast.error(result.error)
      toast.success("Documento guardado")
      setDescription("")
      load()
    } finally {
      setSending(false)
    }
  }

  async function remove(document: Document) {
    setRemoving(null)
    const result = await deleteClientDocument(clientId, document.id)
    if (!result.success) return void toast.error(result.error)
    toast.success("Documento excluído")
    load()
  }

  return (
    <div className="space-y-4">
      {data.canWrite && (
        <div className="flex flex-wrap items-center gap-2">
          <Input className="max-w-md" aria-label="Descrição do documento" placeholder="Descrição (opcional)" maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />
          <input
            ref={input}
            type="file"
            className="hidden"
            accept={ATTACHMENT_EXTENSIONS.map((e) => `.${e}`).join(",")}
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ""
              if (file) void send(file)
            }}
          />
          <Button onClick={() => input.current?.click()} disabled={sending}>
            {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />} Enviar documento
          </Button>
          <p className="w-full text-xs text-muted-foreground">Até 4 MB. Não guarde senhas em documentos.</p>
        </div>
      )}
      {data.documents.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum documento guardado.</p>
      ) : (
        <ul className="space-y-2">
          {data.documents.map((document) => (
            <li key={document.id} className="flex items-center gap-2 rounded-md border border-input p-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{document.name}</p>
                <p className="text-xs text-muted-foreground">
                  {[document.description, size(document.size), document.uploadedByName, formatDate(document.createdAt)].filter(Boolean).join(" · ")}
                </p>
              </div>
              <Button variant="ghost" size="sm" aria-label={`Baixar ${document.name}`} render={<a href={`/api/clients/documents/${document.id}`} />}>
                <Download className="h-4 w-4" />
              </Button>
              {data.canWrite && (
                <Button variant="ghost" size="sm" aria-label={`Excluir ${document.name}`} onClick={() => setRemoving(document)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
        title="Excluir documento?"
        description={`${removing?.name ?? ""} deixa de aparecer no cliente.`}
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => removing && void remove(removing)}
      />
    </div>
  )
}
