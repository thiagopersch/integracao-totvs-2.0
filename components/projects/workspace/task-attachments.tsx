"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Download, Loader2, Paperclip, Trash2 } from "lucide-react"
import { addTaskAttachment, deleteTaskAttachment, getTaskAttachments } from "@/actions/task-thread"
import { Button } from "@/components/ui/button"
import { ATTACHMENT_EXTENSIONS, attachmentError } from "@/lib/demand-attachments"
import { toast } from "@/lib/toast"

type Files = Awaited<ReturnType<typeof getTaskAttachments>>

export function TaskAttachments({ projectId, taskId, canWrite }: { projectId: string; taskId: string; canWrite: boolean }) {
  const [files, setFiles] = useState<Files | null>(null)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const load = useCallback(
    () => getTaskAttachments(projectId, taskId).then(setFiles).catch(() => toast.error("Não foi possível carregar os anexos")),
    [projectId, taskId]
  )
  useEffect(() => {
    void load()
  }, [load])

  async function run(action: () => Promise<{ success: true } | { success: false; error: string }>) {
    setBusy(true)
    const result = await action().catch(() => ({ success: false as const, error: "Não foi possível concluir" }))
    setBusy(false)
    if (!result.success) return void toast.error(result.error)
    await load()
  }

  function attach(file: File | undefined) {
    if (!file) return
    const invalid = attachmentError(file)
    if (invalid) return void toast.error(invalid)
    const formData = new FormData()
    formData.set("file", file)
    void run(() => addTaskAttachment(projectId, taskId, formData))
  }

  return (
    <div className="space-y-2">
      {files?.length === 0 && <p className="text-sm text-muted-foreground">Nenhum anexo.</p>}
      {files?.map((file) => (
        <div key={file.id} className="flex items-center gap-2 text-sm">
          <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate">{file.name}</span>
          <a href={`/api/projects/attachments/${file.id}`} aria-label={`Baixar ${file.name}`} className="text-muted-foreground hover:text-foreground">
            <Download className="h-4 w-4" />
          </a>
          {canWrite && (
            <button type="button" disabled={busy} aria-label={`Excluir ${file.name}`} className="text-muted-foreground hover:text-destructive" onClick={() => void run(() => deleteTaskAttachment(projectId, taskId, file.id))}>
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      ))}
      {canWrite && (
        <>
          <input
            ref={input}
            type="file"
            className="hidden"
            accept={ATTACHMENT_EXTENSIONS.map((e) => `.${e}`).join(",")}
            onChange={(event) => {
              attach(event.target.files?.[0])
              event.target.value = ""
            }}
          />
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Paperclip className="mr-2 h-4 w-4" />} Anexar (até 4 MB)
          </Button>
        </>
      )}
    </div>
  )
}
