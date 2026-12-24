"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { commentClientRequest, openClientRequest } from "@/actions/share-portal"
import { RequestThread } from "@/components/client-requests/request-thread"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/lib/toast"
import { REQUEST_STATUS_LABELS, type RequestStatus } from "@/schemas/client-request.schema"
import type { RequestView } from "@/services/client-request.service"

export function ShareRequestsView({ publicId, requests }: { publicId: string; requests: RequestView[] }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [authorName, setAuthorName] = useState("")
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [openId, setOpenId] = useState<string | null>(null)
  const [comment, setComment] = useState("")

  function send(action: () => Promise<{ success: boolean; error?: string }>, done: () => void) {
    startTransition(async () => {
      const result = await action()
      if (!result.success) return void toast.error(result.error ?? "Não foi possível enviar")
      done()
      router.refresh()
    })
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Novo pedido</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              send(
                () => openClientRequest(publicId, { authorName, title, description }),
                () => {
                  setTitle("")
                  setDescription("")
                  toast.success("Pedido enviado para a equipe")
                }
              )
            }}
          >
            <div className="grid gap-4 md:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="author">Seu nome</FieldLabel>
                <Input id="author" required minLength={2} maxLength={80} value={authorName} onChange={(e) => setAuthorName(e.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="title">Assunto</FieldLabel>
                <Input id="title" required minLength={3} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="description">O que você precisa</FieldLabel>
              <Textarea id="description" required rows={4} maxLength={4000} value={description} onChange={(e) => setDescription(e.target.value)} />
            </Field>
            <p className="text-xs text-muted-foreground">Não envie senhas nem dados pessoais de terceiros.</p>
            <Button type="submit" disabled={pending}>
              Enviar pedido
            </Button>
          </form>
        </CardContent>
      </Card>

      {requests.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum pedido ainda.</p>
      ) : (
        requests.map((request) => (
          <Card key={request.id}>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <CardTitle className="break-words text-base">{request.title}</CardTitle>
                <p className="text-sm text-muted-foreground">{REQUEST_STATUS_LABELS[request.status as RequestStatus] ?? request.status}</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                aria-expanded={openId === request.id}
                onClick={() => {
                  setOpenId(openId === request.id ? null : request.id)
                  setComment("")
                }}
              >
                {openId === request.id ? "Fechar" : `Ver conversa (${request.messages.length})`}
              </Button>
            </CardHeader>
            {openId === request.id && (
              <CardContent className="space-y-3">
                <RequestThread request={request} />
                <Field>
                  <FieldLabel htmlFor="comment">Comentar (preencha o seu nome no campo acima)</FieldLabel>
                  <Textarea id="comment" rows={3} maxLength={4000} value={comment} onChange={(e) => setComment(e.target.value)} />
                </Field>
                <Button
                  disabled={pending || comment.trim().length < 2}
                  onClick={() => send(() => commentClientRequest(publicId, { requestId: request.id, authorName, body: comment }), () => setComment(""))}
                >
                  Enviar comentário
                </Button>
              </CardContent>
            )}
          </Card>
        ))
      )}
    </div>
  )
}
