"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { saveWebhook, testWebhook } from "@/actions/webhooks"
import { PageHeader } from "@/components/shared/page-header"
import { ActionBar } from "@/components/shared/action-bar"
import { SectionTabs } from "@/components/shared/section-tabs"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useLeaveGuard } from "@/hooks/use-leave-guard"
import { MESSAGE_EVENT_GROUPS, MESSAGE_EVENT_LABELS } from "@/lib/message-templates/events"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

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
    <div className="space-y-4 p-4 md:p-6">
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
      <SectionTabs
        sections={groups.map((group) => ({
          value: group.label,
          label: `${group.label} (${group.events.filter((e) => events.includes(e)).length}/${group.events.length})`,
          content: (
            <fieldset className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <legend className="sr-only">{group.label}</legend>
              {group.events.map((event) => {
                const checked = events.includes(event)
                return (
                  <label
                    key={event}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-2 text-sm",
                      checked ? "border-primary bg-primary/10 font-medium" : "hover:bg-muted"
                    )}
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(v) => setEvents((current) => (v === true ? [...current, event] : current.filter((e) => e !== event)))}
                    />
                    {MESSAGE_EVENT_LABELS[event]}
                  </label>
                )
              })}
            </fieldset>
          ),
        }))}
      />
      <ActionBar>
        <Button variant="outline" disabled={busy || !props.configured || dirty} onClick={() => run(testWebhook, "Mensagem de teste enviada")}>
          Enviar teste
        </Button>
        <Button disabled={busy} onClick={() => run(() => saveWebhook({ url, events, enabled }), "Webhook salvo")}>
          Salvar
        </Button>
      </ActionBar>
      {confirm}
    </div>
  )
}
