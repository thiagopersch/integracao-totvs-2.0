"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Copy, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ActionBar } from "@/components/shared/action-bar"
import { Card, CardContent } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PasswordInput } from "@/components/ui/password-input"
import { toast } from "@/lib/toast"
import { saveGoogleAgendaSettings } from "@/actions/integrations/google-agenda"

type Settings = { clientId: string; allowedDomains: string[]; enabled: boolean } | null

const ADMIN_STEPS = [
  "No Google Cloud, crie um projeto dentro da organização.",
  "Ative a Google Calendar API e a People API.",
  "Configure a tela de consentimento como Interna.",
  "Crie um cliente OAuth do tipo Aplicativo da Web com o redirecionamento abaixo.",
  "No Admin console, em Segurança > Acesso e controle de dados > Controles de API, marque o client ID como Confiável.",
  "Confirme que o compartilhamento de contatos do diretório está ativo.",
]

export function GoogleAgendaSettingsForm({ initial, redirectUri }: { initial: Settings; redirectUri: string }) {
  const router = useRouter()
  const [clientId, setClientId] = useState(initial?.clientId ?? "")
  const [clientSecret, setClientSecret] = useState("")
  const [domains, setDomains] = useState(initial?.allowedDomains.join(", ") ?? "")
  const [enabled, setEnabled] = useState(initial?.enabled ?? true)
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    const allowedDomains = domains.split(/[\s,;]+/).filter(Boolean)
    if (!clientId || !allowedDomains.length || (!initial && !clientSecret)) {
      toast.error("Preencha o client ID, o client secret e ao menos um domínio")
      return
    }
    setSaving(true)
    const result = await saveGoogleAgendaSettings({ clientId, clientSecret, allowedDomains, enabled })
    setSaving(false)
    if (!result.success) {
      toast.error(result.error)
      return
    }
    toast.success("Configuração salva")
    setClientSecret("")
    router.refresh()
  }

  async function copy(text: string) {
    await navigator.clipboard.writeText(text)
    toast.success("Copiado")
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Card>
        <CardContent className="pt-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <Field>
              <FieldLabel htmlFor="clientId">Client ID</FieldLabel>
              <Input
                id="clientId"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                placeholder="000000000000-xxxx.apps.googleusercontent.com"
                autoComplete="off"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="clientSecret">{initial ? "Novo client secret" : "Client secret"}</FieldLabel>
              <PasswordInput
                id="clientSecret"
                value={clientSecret}
                onChange={setClientSecret}
                placeholder={initial ? "Deixe em branco para manter o atual" : "Client secret"}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="domains">Domínios permitidos</FieldLabel>
              <Input
                id="domains"
                value={domains}
                onChange={(e) => setDomains(e.target.value)}
                placeholder="empresa.com.br, time.empresa.com.br"
              />
              <FieldDescription>
                Só contas Google desses domínios podem ser conectadas. Separe por vírgula.
              </FieldDescription>
            </Field>
            <div className="flex items-center gap-2">
              <Checkbox id="enabled" checked={enabled} onCheckedChange={setEnabled} />
              <Label htmlFor="enabled">Integração ativa</Label>
            </div>
            {initial && clientId !== initial.clientId && (
              <p className="text-sm text-destructive">Trocar o client ID desconecta todos os usuários já conectados.</p>
            )}
            <ActionBar>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Salvar
              </Button>
            </ActionBar>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-3 pt-6 text-sm">
          <h2 className="font-semibold">O que pedir ao administrador do Workspace</h2>
          <ol className="list-decimal space-y-1 pl-4 text-muted-foreground">
            {ADMIN_STEPS.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <div className="space-y-1">
            <p className="font-medium">URL de redirecionamento</p>
            {redirectUri ? (
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 break-all rounded bg-muted p-2 text-xs">{redirectUri}</code>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Copiar URL"
                  onClick={() => copy(redirectUri)}
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <p className="text-destructive">Defina NEXT_PUBLIC_APP_URL no ambiente.</p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
