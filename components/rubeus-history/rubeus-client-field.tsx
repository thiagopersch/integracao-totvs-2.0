"use client"

import { History } from "lucide-react"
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
  const { clients, clientId, selectClient, clientError, restored } = history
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
            selectClient(id)
            const linkCrm = clients.find((c) => c.id === id)?.linkCrm
            if (linkCrm && onLinkCrm) onLinkCrm(linkCrm)
          }}
        />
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
