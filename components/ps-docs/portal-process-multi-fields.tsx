"use client"

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react"
import { listPortalsSelectiveProcesses } from "@/actions/integrations/ps-portal-docs"
import { portalLabel, type Portal } from "@/components/ps-docs/portal-select"
import { processLabel } from "@/components/ps-docs/process-select"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { MultiSelect, type MultiSelectItem } from "@/components/ui/multi-select"
import { Skeleton } from "@/components/ui/skeleton"
import type { PsCredentials } from "@/lib/ps-docs/credential"
import { processKey, pruneByPortals, type PortalProcessList } from "@/lib/ps-docs/process-selection"
import { toast } from "@/lib/toast"

type ProcessOption = PortalProcessList["processes"][number]
type ProcessLoader = (idPortals: string[]) => Promise<{ success: true; results: PortalProcessList[] } | { success: false; error: string }>

export interface MultiProcessesState {
  /** Active processes of each selected portal already read. */
  byPortal: Record<string, ProcessOption[]>
  loading: boolean
  /** Reads the lists again (e.g. after "Recarregar portais"). */
  reload: () => void
}

const NONE: Record<string, ProcessOption[]> = {}

/** Title of a portal for labels and run results; falls back to the id while the list isn't loaded. */
export const portalTitleOf = (portals: Portal[] | null, idPortal: string) => portals?.find((p) => String(p.id) === idPortal)?.title ?? `Portal ${idPortal}`

/**
 * Active selective processes of every selected portal. Each portal is read once per session; picking
 * another one only reads the new portal.
 */
export function useMultiProcesses({
  credentials,
  cookieReady,
  idPortals,
  loader,
}: {
  credentials: PsCredentials
  cookieReady: boolean
  idPortals: string[]
  /** Defaults to the PS structure reader. */
  loader?: ProcessLoader
}): MultiProcessesState {
  const session = cookieReady ? credentials.session : ""
  const [state, setState] = useState<{ session: string; byPortal: Record<string, ProcessOption[]> }>({ session: "", byPortal: {} })
  const pending = useRef(new Set<string>())
  const currentSession = useRef(session)

  const byPortal = session && state.session === session ? state.byPortal : NONE
  const missingKey = session ? idPortals.filter((id) => !byPortal[id]).join(",") : ""

  const read = useEffectEvent(async (askedSession: string, ids: string[]) => {
    const lists: Record<string, ProcessOption[]> = Object.fromEntries(ids.map((id) => [id, []]))
    try {
      const res = await (loader ? loader(ids) : listPortalsSelectiveProcesses({ credentials, idPortals: ids }))
      if (!res.success) toast.error(res.error || "Erro ao listar os processos seletivos")
      else {
        for (const result of res.results) {
          lists[result.idPortal] = [...result.processes].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
          if (result.error) toast.error(`Portal ${result.idPortal}: ${result.error}`)
        }
      }
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      for (const id of ids) pending.current.delete(`${askedSession}|${id}`)
    }
    // Another client/cookie was picked meanwhile: these lists belong to a session that's gone.
    if (currentSession.current !== askedSession) return
    setState((prev) => ({ session: askedSession, byPortal: { ...(prev.session === askedSession ? prev.byPortal : {}), ...lists } }))
  })

  useEffect(() => {
    currentSession.current = session
    if (!missingKey) return
    const ids = missingKey.split(",").filter((id) => !pending.current.has(`${session}|${id}`))
    if (ids.length === 0) return
    for (const id of ids) pending.current.add(`${session}|${id}`)
    void read(session, ids)
  }, [session, missingKey])

  return { byPortal, loading: !!missingKey, reload: () => setState({ session: "", byPortal: {} }) }
}

/** "Portais *" — searchable multi select of the client's active portals. */
export function PortalMultiField({
  portals,
  loading,
  value,
  onChange,
  error,
  disabled,
  children,
}: {
  portals: Portal[] | null
  loading: boolean
  value: string[]
  onChange: (ids: string[]) => void
  error?: string
  disabled?: boolean
  /** Shown under the select (e.g. "Carregar portais"). */
  children?: React.ReactNode
}) {
  const items = useMemo(() => {
    const list: MultiSelectItem[] = (portals ?? []).map((p) => ({ value: String(p.id), label: portalLabel(p) }))
    // A portal restored from the history (or no longer active) stays visible instead of vanishing.
    for (const id of value) if (!list.some((item) => item.value === id)) list.unshift({ value: id, label: `Portal ${id} (${id})` })
    return list
  }, [portals, value])

  return (
    <Field>
      <FieldLabel htmlFor="idPortals">Portais *</FieldLabel>
      {loading ? (
        <Skeleton className="h-10 w-full" />
      ) : (
        <MultiSelect
          id="idPortals"
          items={items}
          value={value}
          onValueChange={onChange}
          maxVisible={2}
          selectAll
          placeholder={!portals ? "Conecte o cliente para carregar" : portals.length === 0 ? "Nenhum portal ativo" : "Selecione os portais"}
          disabled={disabled || items.length === 0}
          aria-invalid={!!error}
        />
      )}
      {children}
      {error && <FieldError>{error}</FieldError>}
    </Field>
  )
}

/** "Processos seletivos" (optional) — grouped by portal when more than one is selected. */
export function ProcessMultiField({
  processes,
  portals,
  idPortals,
  value,
  onChange,
  disabled,
}: {
  processes: MultiProcessesState
  portals: Portal[] | null
  idPortals: string[]
  /** `idPortal:idPs` keys. */
  value: string[]
  onChange: (keys: string[]) => void
  disabled?: boolean
}) {
  const { byPortal, loading } = processes
  const items = useMemo(() => {
    const grouped = idPortals.length > 1
    const group = (idPortal: string) => (grouped ? portalTitleOf(portals, idPortal) : undefined)
    const list: MultiSelectItem[] = idPortals.flatMap((idPortal) =>
      (byPortal[idPortal] ?? []).map((p) => ({ value: processKey(idPortal, p.id), label: processLabel(p), group: group(idPortal) }))
    )
    for (const key of value) {
      if (list.some((item) => item.value === key)) continue
      const [idPortal, idPs] = key.split(":")
      list.unshift({ value: key, label: `Processo ${idPs} (${idPs})`, group: group(idPortal) })
    }
    return list
  }, [byPortal, idPortals, portals, value])

  const read = idPortals.length > 0 && idPortals.every((id) => byPortal[id])
  const leftOut = value.length > 0 ? idPortals.filter((id) => !value.some((key) => key.startsWith(`${id}:`))).length : 0

  return (
    <Field>
      <FieldLabel htmlFor="processos">Processos seletivos</FieldLabel>
      {loading ? (
        <Skeleton className="h-10 w-full" />
      ) : (
        <MultiSelect
          id="processos"
          items={items}
          value={value}
          onValueChange={onChange}
          maxVisible={2}
          selectAll
          placeholder={idPortals.length === 0 ? "Selecione o portal primeiro" : items.length > 0 ? "Todos os processos" : read ? "Nenhum processo ativo" : "Conecte o cliente para carregar"}
          disabled={disabled || idPortals.length === 0 || items.length === 0}
        />
      )}
      <FieldDescription>
        {leftOut > 0
          ? `Só os processos marcados entram: ${leftOut} portal(is) sem processo marcado fica(m) de fora.`
          : "Opcional: vazio usa todos os processos ativos dos portais selecionados."}
      </FieldDescription>
    </Field>
  )
}

/** "Portais *" → "Processos seletivos" cascade, rendered as two grid cells. */
export function PortalProcessMultiFields({
  portals,
  loadingPortals,
  processes,
  idPortals,
  processos,
  onPortalsChange,
  onProcessosChange,
  portalError,
  disabled,
  children,
}: {
  portals: Portal[] | null
  loadingPortals: boolean
  processes: MultiProcessesState
  idPortals: string[]
  processos: string[]
  onPortalsChange: (ids: string[]) => void
  onProcessosChange: (keys: string[]) => void
  portalError?: string
  disabled?: boolean
  /** Shown under the portal select (e.g. "Carregar portais"). */
  children?: React.ReactNode
}) {
  return (
    <>
      <PortalMultiField
        portals={portals}
        loading={loadingPortals}
        value={idPortals}
        onChange={(ids) => {
          onPortalsChange(ids)
          onProcessosChange(pruneByPortals(processos, ids))
        }}
        error={portalError}
        disabled={disabled}
      >
        {children}
      </PortalMultiField>
      <ProcessMultiField processes={processes} portals={portals} idPortals={idPortals} value={processos} onChange={onProcessosChange} disabled={disabled} />
    </>
  )
}
