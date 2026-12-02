"use client"

import { useState } from "react"
import { Copy, KeyRound, Loader2 } from "lucide-react"
import { toast } from "@/lib/toast"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { saveGoogleSettings } from "@/actions/integrations/google-settings"
import { useUrlParams } from "@/hooks/use-url-params"
import type { GoogleAccount } from "./shared"
import { ActionBar } from "@/components/shared/action-bar"

function copy(text: string) {
  navigator.clipboard.writeText(text).then(
    () => toast.success("E-mail copiado"),
    () => toast.error("Não foi possível copiar")
  )
}

export function GoogleSettingsCard({ google, canManage }: { google: GoogleAccount | null; canManage: boolean }) {
  const { refresh } = useUrlParams()
  const [open, setOpen] = useState(!google && canManage)
  const [json, setJson] = useState("")
  const [enabled, setEnabled] = useState(google?.enabled ?? true)
  const [saving, setSaving] = useState(false)

  async function handleSave() {
    setSaving(true)
    const result = await saveGoogleSettings({ serviceAccountJson: json, enabled })
    setSaving(false)
    if (!result.success) {
      toast.error(result.error || "Erro ao salvar")
      return
    }
    toast.success("Conta de serviço salva")
    setJson("")
    setOpen(false)
    refresh()
  }

  return (
    <Card>
      <CardContent className="space-y-3 pt-6 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-medium">
              <KeyRound className="h-4 w-4" /> Conta de serviço do Google
              {google && !google.enabled && <Badge variant="outline">desativada</Badge>}
            </div>
            {google ? (
              <div className="flex flex-wrap items-center gap-1 text-muted-foreground">
                Compartilhe cada planilha como <strong>Editor</strong> com
                <code className="min-w-0 break-all rounded bg-muted px-1.5 py-0.5 text-foreground">{google.serviceAccountEmail}</code>
                <Button variant="ghost" size="icon-sm" aria-label="Copiar e-mail" onClick={() => copy(google.serviceAccountEmail)}>
                  <Copy className="h-3.5 w-3.5" />
                </Button>
              </div>
            ) : (
              <div className="text-muted-foreground">
                {canManage
                  ? "Nenhuma conta de serviço configurada: cole abaixo a chave JSON para o sistema poder editar as planilhas."
                  : "Nenhuma conta de serviço configurada. Peça a um administrador para configurá-la."}
              </div>
            )}
          </div>
          {canManage && google && !open && (
            <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
              Alterar chave
            </Button>
          )}
        </div>

        {canManage && open && (
          <div className="space-y-3">
            <Field>
              <FieldLabel htmlFor="gs-key">{google ? "Nova chave JSON (opcional)" : "Chave JSON da conta de serviço"}</FieldLabel>
              <Textarea
                id="gs-key"
                rows={5}
                className="font-mono text-xs"
                value={json}
                onChange={(e) => setJson(e.target.value)}
                placeholder={google ? "Deixe em branco para manter a chave atual" : '{ "type": "service_account", "client_email": "...", "private_key": "..." }'}
              />
              <FieldDescription>
                No Google Cloud: ative a <strong>Google Sheets API</strong>, crie uma conta de serviço em IAM &gt; Contas de serviço e
                baixe uma chave do tipo JSON. Ela fica criptografada e nunca é exibida novamente.
              </FieldDescription>
            </Field>
            <div className="flex items-center gap-2">
              <Switch id="gs-enabled" checked={enabled} onCheckedChange={setEnabled} />
              <Label htmlFor="gs-enabled">Integração ativa</Label>
            </div>
            <ActionBar>
              <Button onClick={handleSave} disabled={saving}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Salvar
              </Button>
              {google && (
                <Button variant="ghost" onClick={() => setOpen(false)}>
                  Cancelar
                </Button>
              )}
            </ActionBar>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
