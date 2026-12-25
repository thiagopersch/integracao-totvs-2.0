"use client"

import { useState } from "react"
import { Loader2, Send } from "lucide-react"
import { saveWhatsAppSettings, sendWhatsAppTest, type getWhatsAppSettings } from "@/actions/integrations/whatsapp-settings"
import { ActionBar } from "@/components/shared/action-bar"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PasswordInput } from "@/components/ui/password-input"
import { toast } from "@/lib/toast"

type Settings = Awaited<ReturnType<typeof getWhatsAppSettings>>

export function WhatsAppSettingsClient({ initialSettings }: { initialSettings: Settings }) {
  const [form, setForm] = useState({
    enabled: false,
    phoneNumberId: "",
    templateName: "",
    templateLanguage: "pt_BR",
    sendToClient: false,
    alertPhone: "",
    ...initialSettings,
    accessToken: "",
  })
  const [saved, setSaved] = useState(!!initialSettings)
  const [saving, setSaving] = useState(false)
  const [testPhone, setTestPhone] = useState("")
  const [testing, setTesting] = useState(false)
  const update = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((prev) => ({ ...prev, [key]: value }))

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    const result = await saveWhatsAppSettings(form)
    setSaving(false)
    if (!result.success) return void toast.error(result.error)
    setSaved(true)
    update("accessToken", "")
    toast.success("Configuração do WhatsApp salva")
  }

  async function test() {
    setTesting(true)
    const result = await sendWhatsAppTest(testPhone)
    setTesting(false)
    if (result.success) toast.success("Mensagem de teste aceita pela Meta")
    else toast.error(result.error)
  }

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div>
          <h2 className="text-base font-semibold">WhatsApp (Meta Cloud API)</h2>
          <p className="text-sm text-muted-foreground">
            Envia o modelo de WhatsApp ativo junto com os e-mails de consumo de horas e de relatório de demandas. Fica
            desligado até você ativar.
          </p>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="waPhoneId">ID do número de telefone</FieldLabel>
              <Input id="waPhoneId" value={form.phoneNumberId} onChange={(e) => update("phoneNumberId", e.target.value)} inputMode="numeric" />
              <FieldDescription>No painel da Meta: WhatsApp › Configuração da API.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="waToken">{saved ? "Novo token de acesso" : "Token de acesso"}</FieldLabel>
              <PasswordInput id="waToken" value={form.accessToken} onChange={(v) => update("accessToken", v)} autoComplete="new-password" />
              <FieldDescription>
                {saved ? "Deixe em branco para manter o atual." : "Use um token permanente; o temporário expira em um dia."}
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="waTemplate">Nome do modelo aprovado</FieldLabel>
              <Input id="waTemplate" value={form.templateName} onChange={(e) => update("templateName", e.target.value)} />
              <FieldDescription>
                Modelo da Meta com uma variável no corpo, que recebe a mensagem. Sem modelo, a Meta só entrega a quem escreveu
                para o número nas últimas 24 horas.
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="waLanguage">Idioma do modelo</FieldLabel>
              <Input id="waLanguage" value={form.templateLanguage} onChange={(e) => update("templateLanguage", e.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="waAlert">Número que recebe os alertas</FieldLabel>
              <Input id="waAlert" type="tel" value={form.alertPhone} onChange={(e) => update("alertPhone", e.target.value)} />
              <FieldDescription>DDD e número. Opcional.</FieldDescription>
            </Field>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="waClient" checked={form.sendToClient} onCheckedChange={(v) => update("sendToClient", v === true)} />
            <Label htmlFor="waClient">Enviar também ao telefone do cliente (só a quem autorizou receber)</Label>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="waEnabled" checked={form.enabled} onCheckedChange={(v) => update("enabled", v === true)} />
            <Label htmlFor="waEnabled">Envio por WhatsApp ativo</Label>
          </div>
          <ActionBar>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="mr-2 size-4 animate-spin" />}
              Salvar
            </Button>
          </ActionBar>
        </form>
        {saved && (
          <div className="flex flex-col gap-2 border-t pt-4 md:flex-row md:items-end">
            <Field className="md:w-72">
              <FieldLabel htmlFor="waTest">Número para o teste</FieldLabel>
              <Input id="waTest" type="tel" value={testPhone} onChange={(e) => setTestPhone(e.target.value)} />
            </Field>
            <Button type="button" variant="outline" onClick={() => void test()} disabled={testing || !testPhone.trim()}>
              {testing ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              Enviar teste
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
