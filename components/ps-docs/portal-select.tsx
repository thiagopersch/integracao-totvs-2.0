"use client"

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react"
import type { UseFormGetValues, UseFormSetValue } from "react-hook-form"
import { listComparePortals } from "@/actions/integrations/ps-compare"
import { Combobox } from "@/components/ui/combobox"
import { Skeleton } from "@/components/ui/skeleton"
import { hasRequiredCredentials, missingCookieNames, parseCookieString, type PsCredentials } from "@/lib/ps-docs/credential"
import { NO_PORTAL_SESSION_MESSAGE } from "@/lib/rubeus-account/messages"
import { toast } from "@/lib/toast"
import type { PsDocsFormInput } from "@/schemas/ps-docs.schema"

export type Portal = { id: number; title: string }

type PortalsLoader = (input: { credentials: PsCredentials }) => Promise<{ success: true; portals: Portal[]; warning?: string } | { success: false; error: string }>

/** Same label as the process pickers: `nome do portal (id do portal)`. */
export const portalLabel = (portal: Portal) => `${portal.title} (${portal.id})`

interface UsePortalsOptions {
  /** Portal admin cookie of the current client (kept by the page). */
  cookie: string
  /** Reader of the active portals; defaults to the PS structure one used by "Comparar processos". */
  loader?: PortalsLoader
  /** Load by itself (debounced) once the cookie is ready. Off = only the manual button loads. */
  autoLoad?: boolean
  /** Called with the fresh list, unless the client/cookie changed meanwhile. */
  onLoaded?: (portals: Portal[]) => void
}

/**
 * Active portals of the client the cookie belongs to — they live only in Rubeus, never in our DB.
 * Loads by itself once the cookie is ready (an "Acessar", a cookie kept from this visit or a pasted
 * one) and `forget()` drops them when the user moves to another client.
 */
export function usePortals({ cookie, loader = listComparePortals, autoLoad = true, onLoaded }: UsePortalsOptions) {
  const [portals, setPortals] = useState<Portal[] | null>(null)
  const [loading, setLoading] = useState(false)
  // Bumped when the client changes or a new load starts, so a stale answer is dropped.
  const request = useRef(0)

  const credentials = useMemo(() => parseCookieString(cookie), [cookie])
  const cookieReady = !!cookie.trim() && missingCookieNames(cookie).length === 0 && hasRequiredCredentials(credentials)

  // Latest callback, read when an answer arrives (it may close over state the page changed meanwhile).
  const onLoadedRef = useRef(onLoaded)
  useEffect(() => {
    onLoadedRef.current = onLoaded
  })

  /** `silent`: automatic load — no toast when there's no session yet. */
  async function load({ silent = false }: { silent?: boolean } = {}) {
    if (!cookieReady) {
      if (!silent) toast.error(NO_PORTAL_SESSION_MESSAGE)
      return
    }
    const current = ++request.current
    setLoading(true)
    try {
      const res = await loader({ credentials })
      // Another client/cookie was picked meanwhile: this answer belongs to a session that's gone.
      if (current !== request.current) return
      if (!res.success) return void toast.error(res.error)
      setPortals(res.portals)
      if (res.warning) toast.warning(res.warning)
      onLoadedRef.current?.(res.portals)
    } catch (e) {
      if (current === request.current) toast.error((e as Error).message)
    } finally {
      if (current === request.current) setLoading(false)
    }
  }

  /** Another client: the portals loaded with the previous session no longer apply. */
  function forget() {
    request.current++
    setLoading(false)
    setPortals(null)
  }

  const autoLoadNow = useEffectEvent(() => void load({ silent: true }))
  useEffect(() => {
    if (!autoLoad || !cookieReady) return
    // Debounced: pasting a cookie by hand changes it on every keystroke.
    const timer = setTimeout(autoLoadNow, 400)
    return () => clearTimeout(timer)
  }, [autoLoad, cookie, cookieReady])

  return { portals, loading, load, forget, credentials, cookieReady }
}

/**
 * `usePortals` bound to the `idPortals` field of the PS docs forms: the form keeps the numeric ids as
 * strings, the select only changes how they are picked. A client switch clears the picked portals and
 * processes (they belong to the previous client); a single active portal is picked automatically.
 */
export function useFormPortals(cookie: string, getValues: UseFormGetValues<PsDocsFormInput>, setValue: UseFormSetValue<PsDocsFormInput>) {
  const options = { shouldValidate: true, shouldDirty: true }
  const select = (ids: string[]) => setValue("idPortals", ids, options)
  const state = usePortals({
    cookie,
    onLoaded: (list) => {
      if (list.length === 1 && getValues("idPortals").length === 0) select([String(list[0].id)])
    },
  })
  const { forget } = state
  return {
    ...state,
    select,
    /** `RubeusConnection.onClientSwitch`. */
    forgetClient: () => {
      forget()
      select([])
      setValue("processos", [], options)
    },
  }
}

interface PortalSelectProps {
  portals: Portal[] | null
  loading: boolean
  /** Numeric portal id as a string; "" = none. */
  value: string
  onChange: (id: string) => void
  id?: string
  disabled?: boolean
  invalid?: boolean
  /** Placeholder once the portals are loaded. */
  placeholder?: string
  /** Placeholder while there is nothing loaded yet. */
  unloadedPlaceholder?: string
}

/** Select of the client's active portals — `nome do portal (id do portal)`, value `String(id)`. */
export function PortalSelect({
  portals,
  loading,
  value,
  onChange,
  id,
  disabled,
  invalid,
  placeholder = "Selecione o portal",
  unloadedPlaceholder = "Conecte o cliente para carregar",
}: PortalSelectProps) {
  const items = useMemo(() => {
    const list = (portals ?? []).map((p) => ({ value: String(p.id), label: portalLabel(p) }))
    // A portal restored from the history (or no longer active) stays visible instead of vanishing.
    if (value && !list.some((item) => item.value === value)) list.unshift({ value, label: `Portal ${value} (${value})` })
    return list
  }, [portals, value])

  if (loading) return <Skeleton className="h-10 w-full" />
  return (
    <Combobox
      id={id}
      items={items}
      value={value}
      onValueChange={onChange}
      placeholder={!portals ? unloadedPlaceholder : portals.length === 0 ? "Nenhum portal ativo" : placeholder}
      disabled={disabled || items.length === 0}
      aria-invalid={invalid}
    />
  )
}
