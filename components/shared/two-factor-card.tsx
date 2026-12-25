"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import QRCode from "qrcode"
import { confirmTwoFactorSetup, disableTwoFactor, startTwoFactorSetup } from "@/actions/two-factor"
import { ActionBar } from "@/components/shared/action-bar"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { PasswordInput } from "@/components/ui/password-input"
import { toast } from "@/lib/toast"

/** Profile: pair an authenticator app. The e-mail code stays available as the alternative. */
export function TwoFactorCard({ enabled }: { enabled: boolean }) {
  const router = useRouter()
  const [setup, setSetup] = useState<{ secret: string; uri: string; qr: string } | null>(null)
  const [code, setCode] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)

  async function run(action: () => Promise<{ success: boolean; error?: string }>, done: string) {
    setBusy(true)
    const result = await action()
    setBusy(false)
    if (!result.success) return toast.error(result.error ?? "Erro")
    toast.success(done)
    setSetup(null)
    setCode("")
    setPassword("")
    router.refresh()
  }

  async function start() {
    setBusy(true)
    const result = await startTwoFactorSetup()
    if (!result.success) {
      setBusy(false)
      return toast.error(result.error)
    }
    // Drawn in the browser: the secret is never sent to an image service. The typed key stays as fallback.
    const qr = await QRCode.toDataURL(result.uri, { width: 220, margin: 2 }).catch(() => "")
    setBusy(false)
    setSetup({ secret: result.secret, uri: result.uri, qr })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Verificação em duas etapas</CardTitle>
        <CardDescription>
          {enabled
            ? "Ativa: ao entrar, o sistema pede o código do aplicativo autenticador (ou um enviado por e-mail)."
            : "Além da senha, o sistema passa a pedir um código do aplicativo autenticador."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {enabled ? (
          <form
            className="flex flex-wrap items-end justify-end gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void run(() => disableTwoFactor(password), "Verificação desativada")
            }}
          >
            <Field className="flex-1">
              <FieldLabel htmlFor="two-factor-password">Sua senha, para desativar</FieldLabel>
              <PasswordInput id="two-factor-password" value={password} onChange={setPassword} autoComplete="current-password" />
            </Field>
            <Button type="submit" variant="outline" disabled={busy || !password}>
              Desativar
            </Button>
          </form>
        ) : !setup ? (
          <ActionBar>
            <Button onClick={start} disabled={busy}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Ativar
            </Button>
          </ActionBar>
        ) : (
          <form
            className="max-w-md space-y-3"
            onSubmit={(e) => {
              e.preventDefault()
              void run(() => confirmTwoFactorSetup(code), "Verificação em duas etapas ativada")
            }}
          >
            <p className="text-sm">
              No aplicativo autenticador (Google Authenticator, Microsoft Authenticator, Authy), leia o código abaixo ou
              escolha “inserir chave de configuração” e use a chave:
            </p>
            {setup.qr && (
              // eslint-disable-next-line @next/next/no-img-element -- generated in the browser, nothing to optimize
              <img src={setup.qr} alt="QR code para o aplicativo autenticador" width={220} height={220} className="rounded-md" />
            )}
            <p className="select-all break-all rounded-md border p-3 font-mono text-sm">{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</p>
            <p className="text-sm">
              Neste celular?{" "}
              <a href={setup.uri} className="text-primary underline">
                Abrir no aplicativo
              </a>
            </p>
            <Field>
              <FieldLabel htmlFor="two-factor-code">Código mostrado pelo aplicativo</FieldLabel>
              <Input
                id="two-factor-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              />
            </Field>
            <ActionBar>
              <Button type="button" variant="outline" onClick={() => setSetup(null)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={busy || code.length !== 6}>
                Confirmar
              </Button>
            </ActionBar>
          </form>
        )}
      </CardContent>
    </Card>
  )
}
