"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { saveWebhook, testWebhook } from "@/actions/webhooks"
import { PageHeader } from "@/components/shared/page-header"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useLeaveGuard } from "@/hooks/use-leave-guard"
import { MESSAGE_EVENT_GROUPS, MESSAGE_EVENT_LABELS } from "@/lib/message-templates/events"
import { toast } from "@/lib/toast"

type Props = { configured: boolean; events: string[]; enabled: boolean }

export function WebhookForm(props: Props) {
  const router = useRouter()
  const [url, setUrl] = useState("")
  const [events, setEvents] = useState(props.events)
  const [enabled, setEnabled] = useState(props.enabled)
  const [busy, setBusy] = useState(false)
  // Client-facing e-mail events never create notifications.
  const groups = MESSAGE_EVENT_GROUPS.filter((g) => g.label !== "Contratos" && g.label !== "Relatórios")
  const dirty = url !== "" || enabled !== props.enabled || [...events].sort().join() !== [...props.events].sort().join()
  const { confirm } = useLeaveGuard(dirty && !busy, {
    onDiscard: () => {
      setUrl("")
      setEvents(props.events)
      setEnabled(props.enabled)
    },
  })

  async function run(action: () => Promise<{ success: boolean; error?: string }>, ok: string) {
    setBusy(true)
    const result = await action()
    setBusy(false)
    if (!result.success) return void toast.error(result.error ?? "Erro")
    toast.success(ok)
    setUrl("")
    router.refresh()
  }

  return (
    <div className="max-w-2xl space-y-4 p-4 md:p-6">
      <PageHeader title="Webhooks" description="Avisar um canal do Teams ou Slack quando algo acontecer" />
      <div className="space-y-1">
        <Label htmlFor="webhook-url">Endereço do webhook</Label>
        <Input
          id="webhook-url"
          type="password"
          autoComplete="off"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={props.configured ? "Salvo. Preencha só para trocar" : "https://hooks.slack.com/services/..."}
        />
      </div>
      <div className="flex items-center gap-2">
        <Checkbox id="webhook-enabled" checked={enabled} onCheckedChange={(v) => setEnabled(v === true)} />
        <Label htmlFor="webhook-enabled">Enviar avisos para o canal</Label>
      </div>
      {groups.map((group) => (
        <fieldset key={group.label} className="space-y-2">
          <legend className="text-sm font-medium">{group.label}</legend>
          {group.events.map((event) => (
            <div key={event} className="flex items-center gap-2">
              <Checkbox
                id={`webhook-${event}`}
                checked={events.includes(event)}
                onCheckedChange={(v) => setEvents((current) => (v === true ? [...current, event] : current.filter((e) => e !== event)))}
              />
              <Label htmlFor={`webhook-${event}`}>{MESSAGE_EVENT_LABELS[event]}</Label>
            </div>
          ))}
        </fieldset>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => run(() => saveWebhook({ url, events, enabled }), "Webhook salvo")}>
          Salvar
        </Button>
        <Button variant="outline" disabled={busy || !props.configured || dirty} onClick={() => run(testWebhook, "Mensagem de teste enviada")}>
          Enviar teste
        </Button>
      </div>
      {confirm}
    </div>
  )
}
