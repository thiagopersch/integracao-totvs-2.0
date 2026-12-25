"use client"

import { useEffect, useEffectEvent, useRef } from "react"
import { LoadPortalsButton } from "@/components/ps-docs/load-portals-button"
import { PortalSelect, type Portal } from "@/components/ps-docs/portal-select"
import { ProcessSelect, useProcesses } from "@/components/ps-docs/process-select"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import type { PsCredentials } from "@/lib/ps-docs/credential"
import type { RubeusRemembered } from "@/lib/rubeus-remembered"
import { usePreference } from "@/providers/preferences-provider"

export interface PortalPickerState {
  portals: Portal[] | null
  loading: boolean
  load: () => Promise<void>
  credentials: PsCredentials
  cookieReady: boolean
}

/**
 * "Portal *" → "Processo seletivo *" cascade, rendered as two grid cells. Picking another portal
 * clears the process (`onPortalChange` is only called by the user, never by a history restore).
 */
export function PortalProcessFields({
  picker,
  idPortal,
  idPs,
  onPortalChange,
  onProcessChange,
  portalError,
  processError,
  disabled,
  clientId,
}: {
  /** When given, portal and process are remembered for this client (opt-in, see RubeusClientField). */
  clientId?: string
  picker: PortalPickerState
  idPortal: string
  idPs: string
  onPortalChange: (id: string) => void
  onProcessChange: (id: string) => void
  portalError?: string
  processError?: string
  disabled?: boolean
}) {
  const { processes, loading } = useProcesses({
    credentials: picker.credentials,
    cookieReady: picker.cookieReady,
    idPortal,
  })

  const [remembered, remember] = usePreference<RubeusRemembered>("rubeus:client")
  const sameClient = !!clientId && remembered?.clientId === clientId
  // Once per visit, and never over a choice or a history restore already on screen.
  const restored = useRef(false)
  const restore = useEffectEvent(() => {
    if (restored.current || !picker.portals) return
    restored.current = true
    if (idPortal || !sameClient || !picker.portals.some((p) => String(p.id) === remembered.idPortal)) return
    onPortalChange(remembered.idPortal!)
    onProcessChange(remembered.idPs ?? "")
  })
  useEffect(() => {
    restore()
  }, [picker.portals])

  return (
    <>
      <Field>
        <FieldLabel htmlFor="idPortal">Portal *</FieldLabel>
        <PortalSelect
          id="idPortal"
          portals={picker.portals}
          loading={picker.loading}
          value={idPortal}
          onChange={(id) => {
            if (id === idPortal) return
            onPortalChange(id)
            onProcessChange("")
            if (sameClient) remember({ ...remembered, idPortal: id, idPs: "" })
          }}
          disabled={disabled}
          invalid={!!portalError}
        />
        <LoadPortalsButton
          onClick={() => void picker.load()}
          loading={picker.loading}
          disabled={!picker.cookieReady || disabled}
          count={picker.portals?.length}
        />
        {portalError && <FieldError>{portalError}</FieldError>}
      </Field>
      <Field>
        <FieldLabel htmlFor="idPs">Processo seletivo *</FieldLabel>
        <ProcessSelect
          id="idPs"
          processes={processes}
          loading={loading}
          value={idPs}
          onChange={(id) => {
            onProcessChange(id)
            if (sameClient) remember({ ...remembered, idPortal, idPs: id })
          }}
          idPortal={idPortal}
          disabled={disabled}
          invalid={!!processError}
        />
        {processError && <FieldError>{processError}</FieldError>}
      </Field>
    </>
  )
}

/** Why the run button is disabled. */
export function MissingFieldsHint({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p className="text-center text-sm text-muted-foreground" role="status">
      {message}
    </p>
  )
}
