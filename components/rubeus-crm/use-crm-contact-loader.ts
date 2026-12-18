"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { getCrmContactBase, getCrmOpportunities, listCrmContactEvents } from "@/actions/rubeus-crm"
import { cacheClear, cacheGet, cacheRefreshers, cacheSet } from "@/lib/rubeus-crm/client-cache"
import { runSequence, type SequenceStep, type StepState } from "@/lib/rubeus-crm/load-sequence"
import type { CrmContactDetail, CrmEvent, CrmOpportunity, CrmProcess } from "@/lib/rubeus-crm/types"

export type SectionId = "base" | "opps" | "events"
export const AUTO_REVALIDATE_MS = 30 * 60_000
const MAX_REFRESH = 20

interface Args {
  clientId: string
  channelId: string | null
  contactId: string
  credentialId: string | null
  /** False until the saved accounts are known (the first account decides which reads happen). */
  enabled: boolean
}

interface Loaded {
  contact: CrmContactDetail | null
  processes: CrmProcess[] | null
  warning?: string
  opportunities: CrmOpportunity[] | null
  events: CrmEvent[] | null
}

export const contactScope = (a: Pick<Args, "clientId" | "contactId" | "credentialId">) => `${a.clientId}:${a.contactId}:${a.credentialId ?? "-"}:`

const IDLE: Record<SectionId, StepState> = { base: "idle", opps: "idle", events: "idle" }
const EMPTY: Loaded = { contact: null, processes: null, opportunities: null, events: null }

/**
 * Reads one contact from the CRM a piece at a time — contact (with every tab of information and the
 * custom fields), then registros, then the event history — so the screen fills in as each one arrives.
 * Everything is kept 30 minutes in this page's memory (and on the server); `revalidate` skips both and
 * also refreshes the registros and event logs already opened. Never more than one request at once.
 */
export function useCrmContactLoader({ clientId, channelId, contactId, credentialId, enabled }: Args) {
  const scope = contactScope({ clientId, contactId, credentialId })
  const [state, setState] = useState<{ scope: string; data: Loaded; status: Record<SectionId, StepState>; errors: Partial<Record<SectionId, string>> }>({ scope: "", data: EMPTY, status: IDLE, errors: {} })
  const [revalidating, setRevalidating] = useState(false)
  const [revision, setRevision] = useState(0)
  const run = useRef(0)
  // Anything still running for the previous contact/account stops between steps.
  const cancel = useCallback(() => {
    run.current++
  }, [])

  const load = useCallback(
    async (force: boolean) => {
      const myRun = ++run.current
      const cancelled = () => run.current !== myRun
      const patch = (fn: (s: typeof state) => typeof state) => setState((s) => (s.scope === scope ? fn(s) : { scope, data: EMPTY, status: IDLE, errors: {} }))
      const ids = { clientId, channelId, contactId }
      // What the registros/logs already opened can refresh on their own, collected before anything is dropped.
      const refreshers = force ? [...cacheRefreshers(scope, "reg:", MAX_REFRESH), ...cacheRefreshers(scope, "log:", MAX_REFRESH)] : []
      if (force) cacheClear(scope, (k) => k.includes("reg:") || k.includes("log:"))

      const step = <T,>(id: SectionId, key: string, read: () => Promise<{ success: true } & Record<string, unknown> | { success: false; error: string }>, apply: (res: never) => T, assign: (d: Loaded, v: T) => Loaded): SequenceStep => ({
        id,
        run: async () => {
          const hit = cacheGet<T>(`${scope}${key}`)
          if (hit !== undefined && !force) {
            patch((s) => ({ ...s, data: assign(s.data, hit) }))
            return
          }
          const res = await read()
          if (!res.success) throw new Error(res.error)
          const value = apply(res as never)
          cacheSet(`${scope}${key}`, value)
          patch((s) => ({ ...s, data: assign(s.data, value) }))
        },
      })

      const steps: SequenceStep[] = [
        step<{ contact: CrmContactDetail | null; processes: CrmProcess[] | null; warning?: string }>(
          "base",
          "base",
          () => getCrmContactBase({ ...ids, credentialId, revalidate: force }),
          (r: { contact: CrmContactDetail | null; processes: CrmProcess[] | null; warning?: string }) => ({ contact: r.contact, processes: r.processes, warning: r.warning }),
          (d, v) => ({ ...d, contact: v.contact, processes: v.processes, warning: v.warning })
        ),
        step<CrmOpportunity[]>("opps", "opps", () => getCrmOpportunities({ ...ids, credentialId, revalidate: force }), (r: { opportunities: CrmOpportunity[] }) => r.opportunities, (d, v) => ({ ...d, opportunities: v })),
      ]
      if (credentialId) {
        steps.push(step<CrmEvent[]>("events", "events", () => listCrmContactEvents({ ...ids, credentialId, revalidate: force }), (r: { events: CrmEvent[] }) => r.events, (d, v) => ({ ...d, events: v })))
      }
      if (force) {
        steps.push({
          id: "opened",
          run: async () => {
            for (const refresh of refreshers) {
              if (cancelled()) return
              await refresh().catch(() => undefined)
            }
          },
        })
      }

      await runSequence(steps, {
        isCancelled: cancelled,
        onState: (id, st, error) => {
          if (id === "opened") return
          patch((s) => ({ ...s, status: { ...s.status, [id]: st }, errors: { ...s.errors, [id]: st === "error" ? error : undefined } }))
        },
      })
      if (!cancelled() && force) setRevision((r) => r + 1)
    },
    [scope, clientId, channelId, contactId, credentialId]
  )

  useEffect(() => {
    if (!enabled) return
    const id = setTimeout(() => void load(false), 0)
    return () => {
      clearTimeout(id)
      cancel()
    }
  }, [enabled, load, cancel])

  // Every 30 minutes, while the tab is visible, everything is read again without clearing the screen.
  const loadRef = useRef(load)
  useEffect(() => {
    loadRef.current = load
  }, [load])
  useEffect(() => {
    if (!enabled) return
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void loadRef.current(true)
    }, AUTO_REVALIDATE_MS)
    return () => clearInterval(id)
  }, [enabled])

  const revalidate = useCallback(async () => {
    setRevalidating(true)
    try {
      await load(true)
    } finally {
      setRevalidating(false)
    }
  }, [load])

  const view = state.scope === scope ? state : { scope, data: EMPTY, status: IDLE, errors: {} as typeof state.errors }
  return { ...view.data, status: view.status, errors: view.errors, revalidating, revalidate, revision, scope }
}
