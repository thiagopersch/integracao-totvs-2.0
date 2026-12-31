"use client"

import { CrmLinkFields } from "@/components/rubeus-history/crm-link-fields"
import { ClientSelect } from "@/components/shared/client-select"
import { Field, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useState } from "react"
import type { RubeusClientOption } from "@/actions/rubeus-history"
import { channelServesCrm, resolveCrmLink } from "@/lib/rubeus-crm/link"
import type { CrmTarget } from "./crm-search"

/**
 * "Cliente" → "Filial"/"CRM" → "Canal". `onChange` receives the channel to use, or "" while the
 * choice is incomplete or the client has no CRM link.
 */
export function useCrmTarget(clients: RubeusClientOption[], targets: CrmTarget[]) {
  const withChannel = clients.filter((c) => targets.some((t) => t.clientId === c.id))
  const [clientId, setClientId] = useState(withChannel[0]?.id ?? "")
  const [crmId, setCrmId] = useState("")
  const [picked, setPicked] = useState("")

  const client = withChannel.find((c) => c.id === clientId)
  const link = client ? resolveCrmLink(client, crmId) : null
  const branch = client?.branches.find((b) => b.crms.some((c) => (crmId ? c.id === crmId : c.link === link)))
  const chosenCrm = crmId || branch?.crms[0]?.id || ""
  const channels = !client || !link ? [] : targets.filter(
    (t) => t.clientId === clientId && (!client.hasBranches || (!!branch && channelServesCrm(t, { branchId: branch.id, crmId: chosenCrm, crmsInBranch: branch.crms.length })))
  )
  const target = channels.find((t) => t.channelId === picked) ?? channels[0]

  return {
    target,
    fields: { clients: withChannel, client, link, crmId, channels, channelId: target?.channelId ?? "" },
    selectClient: (id: string) => {
      setClientId(id)
      setCrmId("")
      setPicked("")
    },
    selectCrm: setCrmId,
    selectChannel: setPicked,
  }
}

export function CrmTargetFields({ fields, selectClient, selectCrm, selectChannel }: Omit<ReturnType<typeof useCrmTarget>, "target">) {
  const { clients, client, link, crmId, channels, channelId } = fields
  const items = channels.map((t) => ({ value: t.channelId, label: `${t.channelName} (origem ${t.origem})` }))
  return (
    <div className="space-y-3">
      <Field>
        <FieldLabel>Cliente</FieldLabel>
        <ClientSelect searchable clients={clients} value={client?.id ?? ""} onValueChange={selectClient} />
      </Field>
      {client && <CrmLinkFields key={client.id} client={client} crmId={crmId} onCrmChange={selectCrm} />}
      <Field>
        <FieldLabel>Canal</FieldLabel>
        <Select items={items} value={channelId || null} disabled={!items.length} onValueChange={(v) => v && selectChannel(v)}>
          <SelectTrigger className="w-full" aria-label="Canal">
            <SelectValue placeholder="Nenhum canal" />
          </SelectTrigger>
          <SelectContent>
            {items.map((i) => (
              <SelectItem key={i.value} value={i.value}>
                {i.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      {link && !items.length && <p className="text-sm text-destructive">Nenhum canal/API Rubeus ativo para este CRM. Cadastre em Clientes → Canais/API Rubeus.</p>}
    </div>
  )
}
