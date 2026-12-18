"use client"

import { useEffect, useRef, useState } from "react"
import { Copy, Eye, Loader2, ShieldAlert } from "lucide-react"
import { revealRubeusCrmChannelToken } from "@/actions/admin/rubeus-crm-channels"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { PasswordInput } from "@/components/ui/password-input"
import { toast } from "@/lib/toast"
import type { ChannelRow } from "./channel-types"

const VISIBLE_SECONDS = 30

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  channel: ChannelRow
}

/**
 * Shows the token for 30 seconds, only after the user types THEIR OWN e-mail and password again.
 * The token lives in this component's state only: it is dropped on timeout, on close and on unmount.
 */
export function ChannelRevealDialog({ open, onOpenChange, channel }: Props) {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [left, setLeft] = useState(0)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  function clearAll() {
    if (timer.current) clearInterval(timer.current)
    timer.current = null
    setToken(null)
    setPassword("")
    setLeft(0)
  }

  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current)
  }, [])

  async function handleReveal() {
    setBusy(true)
    const result = await revealRubeusCrmChannelToken(channel.id, { email, password })
    setBusy(false)
    setPassword("")
    if (!result.success) {
      toast.error(result.error)
      return
    }
    setToken(result.token)
    setLeft(VISIBLE_SECONDS)
    timer.current = setInterval(() => {
      setLeft((s) => {
        if (s <= 1) {
          clearAll()
          return 0
        }
        return s - 1
      })
    }, 1000)
  }

  async function handleCopy() {
    if (!token) return
    await navigator.clipboard.writeText(token)
    toast.success("Token copiado")
  }

  return (
    <Dialog
      open={open}
      dirty={false}
      onOpenChange={(next) => {
        if (!next) {
          clearAll()
          setEmail("")
        }
        onOpenChange(next)
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Eye className="h-4 w-4" /> Ver token — {channel.name}
          </DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-4">
          {token ? (
            <Field>
              <FieldLabel>Token</FieldLabel>
              <div className="flex gap-2">
                <Input readOnly value={token} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
                <Button variant="outline" onClick={() => void handleCopy()} aria-label="Copiar token">
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
              <FieldDescription>Some da tela em {left}s. Esta visualização ficou registrada no histórico de acesso.</FieldDescription>
            </Field>
          ) : (
            <>
              <p className="flex items-start gap-2 text-sm text-muted-foreground">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                Para ver o token, confirme o <b>seu</b> e-mail e senha de acesso a este sistema. A solicitação (e tentativas negadas) fica registrada com seu nome, data e hora.
              </p>
              <Field>
                <FieldLabel htmlFor="rv-email">Seu e-mail</FieldLabel>
                <Input id="rv-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" spellCheck={false} />
              </Field>
              <Field>
                <FieldLabel htmlFor="rv-password">Sua senha</FieldLabel>
                <PasswordInput id="rv-password" value={password} onChange={setPassword} autoComplete="current-password" />
              </Field>
            </>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
          {!token && (
            <Button onClick={handleReveal} disabled={busy || !email || !password}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Confirmar e ver
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
