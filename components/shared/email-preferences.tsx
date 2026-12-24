"use client"

import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { readEmailPreference } from "@/lib/email-preferences"
import { MESSAGE_EVENT_GROUPS, MESSAGE_EVENT_LABELS } from "@/lib/message-templates/events"
import { usePreference } from "@/providers/preferences-provider"

/** Which notifications also go by e-mail, and whether they go at once or in one daily message. */
export function EmailPreferences() {
  const [stored, save] = usePreference<unknown>("email")
  const preference = readEmailPreference(stored)
  // Client-facing e-mails (contract usage, demand report) are not notifications to the user.
  const groups = MESSAGE_EVENT_GROUPS.filter((g) => g.label !== "Contratos" && g.label !== "Relatórios")

  function toggle(event: string, wanted: boolean) {
    const muted = wanted ? preference.muted.filter((m) => m !== event) : [...preference.muted, event]
    save({ ...preference, muted })
  }

  return (
    <div className="space-y-4 border-l border-border pl-4">
      <div className="flex items-center gap-2">
        <Checkbox id="email-digest" checked={preference.digest} onCheckedChange={(v) => save({ ...preference, digest: v === true })} />
        <Label htmlFor="email-digest">Juntar em um resumo diário, em vez de um e-mail por aviso</Label>
      </div>
      <p className="text-sm text-muted-foreground">Receber por e-mail:</p>
      {groups.map((group) => (
        <fieldset key={group.label} className="space-y-2">
          <legend className="text-sm font-medium">{group.label}</legend>
          {group.events.map((event) => (
            <div key={event} className="flex items-center gap-2">
              <Checkbox id={`email-${event}`} checked={!preference.muted.includes(event)} onCheckedChange={(v) => toggle(event, v === true)} />
              <Label htmlFor={`email-${event}`}>{MESSAGE_EVENT_LABELS[event]}</Label>
            </div>
          ))}
        </fieldset>
      ))}
    </div>
  )
}
