"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Download, Loader2, Paperclip, Trash2 } from "lucide-react"
import { toast } from "@/lib/toast"
import { addDemandAttachment, addDemandComment, deleteDemandAttachment, deleteDemandComment, getDemandThread } from "@/actions/demand-thread"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { useHasPermission } from "@/hooks/use-permissions"
import { ATTACHMENT_EXTENSIONS, attachmentError } from "@/lib/demand-attachments"

type Thread = Awaited<ReturnType<typeof getDemandThread>>

const when = (date: Date) => new Date(date).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`)

export function DemandThreadDialog({ demand, onClose }: { demand: { id: string; name: string } | null; onClose: () => void }) {
  const [comment, setComment] = useState("")
  return (
    <Dialog open={!!demand} onOpenChange={(open) => !open && onClose()} dirty={!!comment.trim()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Comentários e anexos — {demand?.name}</DialogTitle>
        </DialogHeader>
        {demand && <ThreadBody key={demand.id} demandId={demand.id} comment={comment} setComment={setComment} />}
      </DialogContent>
    </Dialog>
  )
}

function ThreadBody({ demandId, comment, setComment }: { demandId: string; comment: string; setComment: (value: string) => void }) {
  const [thread, setThread] = useState<Thread | null>(null)
  const [busy, setBusy] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const canWrite = useHasPermission("demands", "update")

  const load = useCallback(
    () => getDemandThread(demandId).then(setThread).catch(() => toast.error("Não foi possível carregar os comentários")),
    [demandId]
  )
  useEffect(() => {
    void load()
  }, [load])

  async function run(action: () => Promise<{ success: true } | { success: false; error: string }>, done?: () => void) {
    setBusy(true)
    const result = await action().catch(() => ({ success: false as const, error: "Não foi possível concluir" }))
    setBusy(false)
    if (!result.success) return toast.error(result.error)
    done?.()
    await load()
  }

  function attach(file: File | undefined) {
    if (!file) return
    const invalid = attachmentError(file)
    if (invalid) return toast.error(invalid)
    const formData = new FormData()
    formData.set("file", file)
    void run(() => addDemandAttachment(demandId, formData))
  }

  if (!thread) {
    return (
      <DialogBody>
        <Skeleton className="h-24 w-full" />
      </DialogBody>
    )
  }

  return (
    <DialogBody className="space-y-5">
      <section className="space-y-2">
        <h3 className="text-sm font-medium">Anexos</h3>
        {thread.attachments.length === 0 && <p className="text-sm text-muted-foreground">Nenhum anexo.</p>}
        {thread.attachments.map((file) => (
          <div key={file.id} className="flex items-center gap-2 text-sm">
            <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">
              {file.originalName} <span className="text-muted-foreground">({size(file.size)}{file.uploadedBy ? ` · ${file.uploadedBy.name}` : ""})</span>
            </span>
            <a href={`/api/demands/attachments/${file.id}`} aria-label={`Baixar ${file.originalName}`} className="text-muted-foreground hover:text-foreground">
              <Download className="h-4 w-4" />
            </a>
            {canWrite && (
              <button type="button" disabled={busy} aria-label={`Excluir ${file.originalName}`} className="text-muted-foreground hover:text-destructive" onClick={() => void run(() => deleteDemandAttachment(demandId, file.id))}>
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        ))}
        {canWrite && (
          <>
            <input
              ref={fileInput}
              type="file"
              className="hidden"
              accept={ATTACHMENT_EXTENSIONS.map((e) => `.${e}`).join(",")}
              onChange={(event) => {
                attach(event.target.files?.[0])
                event.target.value = ""
              }}
            />
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => fileInput.current?.click()}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Paperclip className="mr-2 h-4 w-4" />} Anexar (até 4 MB)
            </Button>
          </>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-medium">Comentários</h3>
        {thread.comments.length === 0 && <p className="text-sm text-muted-foreground">Nenhum comentário.</p>}
        {thread.comments.map((item) => (
          <div key={item.id} className="rounded-lg bg-muted p-3 text-sm">
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                {item.user.name} · {when(item.createdAt)}
              </span>
              {canWrite && item.userId === thread.userId && (
                <button type="button" disabled={busy} aria-label="Excluir comentário" className="hover:text-destructive" onClick={() => void run(() => deleteDemandComment(demandId, item.id))}>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <p className="mt-1 whitespace-pre-wrap break-words">{item.content}</p>
          </div>
        ))}
        {canWrite && (
          <>
            <Textarea aria-label="Novo comentário" value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Escreva um comentário" maxLength={5000} />
            <Button type="button" size="sm" disabled={busy || !comment.trim()} onClick={() => void run(() => addDemandComment(demandId, comment), () => setComment(""))}>
              Comentar
            </Button>
          </>
        )}
      </section>
    </DialogBody>
  )
}
