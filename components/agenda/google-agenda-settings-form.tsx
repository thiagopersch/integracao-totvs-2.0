"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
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
import { GoogleAgendaSetupGuide } from "@/components/agenda/google-agenda-setup-guide"

type Settings = { clientId: string; allowedDomains: string[]; enabled: boolean } | null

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

  return (
    <div className="grid gap-4 items-start lg:grid-cols-2">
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

      <GoogleAgendaSetupGuide redirectUri={redirectUri} />
    </div>
  )
}
