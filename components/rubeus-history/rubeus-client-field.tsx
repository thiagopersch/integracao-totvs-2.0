"use client"

import { History } from "lucide-react"
import { useEffect, useEffectEvent, useRef } from "react"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { rememberClient, type RubeusRemembered } from "@/lib/rubeus-remembered"
import { usePreference } from "@/providers/preferences-provider"
import { ClientSelect } from "@/components/shared/client-select"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Skeleton } from "@/components/ui/skeleton"
import type { RubeusHistoryField } from "@/components/rubeus-history/use-rubeus-history"

/**
 * Mandatory "Cliente" field of the Rubeus tools. Choosing a client links the generation to its
 * history and, through `onLinkCrm`, prefills the CRM link registered for that client.
 */
export function RubeusClientField({
  history,
  onLinkCrm,
  disabled,
  hint = "A geração fica salva no histórico do cliente (Cadastros › Clientes).",
}: {
  history: RubeusHistoryField
  onLinkCrm?: (linkCrm: string) => void
  disabled?: boolean
  hint?: string
}) {
  const { clients, clientId, selectClient, clientError, restored, historyId } = history
  // Off until the person ticks it; the choice is theirs alone and only picks the client (never a session).
  const [remembered, remember] = usePreference<RubeusRemembered>("rubeus:client")
  const remembering = !!remembered?.clientId

  function choose(id: string) {
    selectClient(id)
    const linkCrm = clients?.find((c) => c.id === id)?.linkCrm
    if (linkCrm && onLinkCrm) onLinkCrm(linkCrm)
  }

  const preselected = useRef(false)
  const preselect = useEffectEvent(() => {
    if (preselected.current || !clients) return
    preselected.current = true
    if (!clientId && !historyId && clients.some((c) => c.id === remembered?.clientId)) choose(remembered!.clientId)
  })
  useEffect(() => {
    preselect()
  }, [clients])
  return (
    <Field>
      <FieldLabel>Cliente *</FieldLabel>
      {clients === null ? (
        <Skeleton className="h-10 w-full" />
      ) : (
        <ClientSelect
          clients={clients}
          value={clientId}
          invalid={clientError}
          disabled={disabled}
          onValueChange={(id) => {
            choose(id)
            if (remembering && id) remember(rememberClient(remembered, id))
          }}
        />
      )}
      {clientId && (
        <Label className="flex items-center gap-2 font-normal">
          <Checkbox checked={remembering} onCheckedChange={(v) => remember(v ? rememberClient(remembered, clientId) : { clientId: "" })} />
          Lembrar cliente, conta salva e processo nas ferramentas da Rubeus
        </Label>
      )}
      {clientError ? (
        <p className="text-sm text-destructive">Selecione o cliente — a geração fica salva no histórico dele.</p>
      ) : restored ? (
        <FieldDescription className="flex items-center gap-1.5">
          <History className="size-3.5" /> Reaberto do histórico: {restored.title} ({new Date(restored.createdAt).toLocaleString("pt-BR")})
        </FieldDescription>
      ) : (
        <FieldDescription>{hint}</FieldDescription>
      )}
    </Field>
  )
}
