"use client"

import { useState } from "react"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { noCrmLinkMessage, resolveCrmLink, type ClientCrmLinks } from "@/lib/rubeus-crm/link"

/**
 * "Filial" and "CRM" of the selected client: only branches with an active Rubeus CRM are listed.
 * A client without branches just shows the warning when its own link is missing.
 */
export function CrmLinkFields({
  client,
  crmId,
  onCrmChange,
  disabled,
}: {
  client: ClientCrmLinks & { id: string }
  crmId: string
  onCrmChange: (crmId: string) => void
  disabled?: boolean
}) {
  const [picked, setPicked] = useState("")
  const { branches, hasBranches } = client
  const link = resolveCrmLink(client, crmId)

  if (!hasBranches || !branches.length) {
    return link ? null : (
      <p role="alert" className="text-sm text-destructive">
        {noCrmLinkMessage(client)}
      </p>
    )
  }

  const branch =
    branches.find((b) => b.crms.some((c) => c.id === crmId)) ??
    branches.find((b) => b.id === picked) ??
    (branches.length === 1 ? branches[0] : undefined)
  const crm = branch?.crms.find((c) => c.id === crmId) ?? (branch?.crms.length === 1 ? branch.crms[0] : undefined)
  const branchItems = branches.map((b) => ({ value: b.id, label: b.name }))
  const crmItems = branch?.crms.map((c) => ({ value: c.id, label: c.name })) ?? []

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      <Field>
        <FieldLabel>Filial *</FieldLabel>
        <Select
          items={branchItems}
          value={branch?.id ?? null}
          disabled={disabled}
          onValueChange={(id) => {
            if (!id) return
            setPicked(id)
            const next = branches.find((b) => b.id === id)
            onCrmChange(next?.crms.length === 1 ? next.crms[0].id : "")
          }}
        >
          <SelectTrigger className="w-full" aria-label="Filial">
            <SelectValue placeholder="Selecione a filial" />
          </SelectTrigger>
          <SelectContent>
            {branchItems.map((i) => (
              <SelectItem key={i.value} value={i.value}>
                {i.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      {branch && (
        <Field>
          <FieldLabel>CRM *</FieldLabel>
          <Select
            items={crmItems}
            value={crm?.id ?? null}
            disabled={disabled}
            onValueChange={(id) => id && onCrmChange(id)}
          >
            <SelectTrigger className="w-full" aria-label="CRM">
              <SelectValue placeholder="Selecione o CRM" />
            </SelectTrigger>
            <SelectContent>
              {crmItems.map((i) => (
                <SelectItem key={i.value} value={i.value}>
                  {i.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}
      {crm && <FieldDescription className="break-all md:col-span-2">{crm.link}</FieldDescription>}
    </div>
  )
}
