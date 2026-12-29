"use client"

import { createContext, useContext, useEffect, useState, type ReactNode } from "react"
import type { Period } from "@/lib/period"
import { InsightsError } from "./insight-parts"

type Fetcher<A, T> = (arg: A) => Promise<T>
type Entry = { data?: unknown; at?: number; request?: Promise<unknown> }
type Cache = Map<object, Map<string, Entry>>

/** What is already known for one (fetcher, argument) pair, loaded or on its way. */
function entryOf(cache: Cache, fetcher: object, key: string): Entry {
  const byKey = cache.get(fetcher) ?? new Map<string, Entry>()
  cache.set(fetcher, byKey)
  const entry = byKey.get(key) ?? {}
  byKey.set(key, entry)
  return entry
}

const CacheContext = createContext<Cache | null>(null)

/**
 * Outside the Dashboard (the client's screen): same horizon as the server's `aggregates` stale window,
 * so going back to a tab inside it reuses what was loaded.
 */
const SHARED_TTL_MS = 60_000
const timed: Cache = new Map()

/** Data the server already rendered with the page. */
export type Seed<A = unknown, T = unknown> = [fetcher: Fetcher<A, T>, arg: A, data: T]

function seededCache(seed: Seed<never, unknown>[]): Cache {
  const cache: Cache = new Map()
  for (const [fetcher, arg, data] of seed) entryOf(cache, fetcher, JSON.stringify(arg)).data = data
  return cache
}

/**
 * Keeps what each tab loaded while the dashboard is open: switching tabs or going back to a period
 * already seen doesn't ask the server again. New server data (`version`) starts it over.
 */
export function DashboardDataProvider({ seed, version, children }: { seed: Seed<never, unknown>[]; version: unknown; children: ReactNode }) {
  const [state, setState] = useState(() => ({ version, cache: seededCache(seed) }))
  if (state.version !== version) setState({ version, cache: seededCache(seed) })
  return <CacheContext.Provider value={state.cache}>{children}</CacheContext.Provider>
}

/**
 * Loads through a Server Action when it mounts and whenever `arg` changes, unless the dashboard
 * already has it. `arg` undefined = nothing to load. While loading, `data` is the previous one.
 */
export function useTabData<A, T>(fetcher: Fetcher<A, T>, arg: A | undefined) {
  const dashboard = useContext(CacheContext)
  const cache = dashboard ?? timed
  const ttl = dashboard ? Infinity : SHARED_TTL_MS
  const [mountedAt] = useState(() => Date.now())
  const key = arg === undefined ? undefined : JSON.stringify(arg)
  const [last, setLast] = useState<{ key?: string; data?: T; failed?: boolean }>({})

  useEffect(() => {
    if (key === undefined) return
    let alive = true
    const entry = entryOf(cache, fetcher, key)
    if (entry.at !== undefined && Date.now() - entry.at >= ttl) {
      entry.data = undefined
      entry.at = undefined
      entry.request = undefined
    }
    if (entry.data === undefined) entry.request ??= fetcher(JSON.parse(key) as A)
    const request = entry.data !== undefined ? Promise.resolve(entry.data) : entry.request!
    request
      .then((data) => {
        entry.data = data
        entry.at ??= Date.now()
        if (alive) setLast({ key, data: data as T })
      })
      .catch(() => {
        entry.request = undefined
        if (alive) setLast({ key, failed: true })
      })
    return () => {
      alive = false
    }
  }, [cache, fetcher, key, ttl])

  const entry = key === undefined ? undefined : cache.get(fetcher)?.get(key)
  const expired = entry?.at !== undefined && mountedAt - entry.at >= ttl
  const known = expired ? undefined : (entry?.data as T | undefined)
  const failed = known === undefined && last.key === key && !!last.failed
  return { data: known ?? last.data, loading: key !== undefined && known === undefined && !failed, failed }
}

/** `useTabData` of a section that follows the period filter. */
export function useInsights<T>(fetcher: Fetcher<Period | null, T>, period: Period | null) {
  return useTabData(fetcher, period ? { year: period.year, month: period.month } : null)
}

/** Loads only while this is on screen, for content whose other state lives in the parent. */
export function TabData<T>({
  fetcher,
  period,
  children,
}: {
  fetcher: Fetcher<Period | null, T>
  period: Period | null
  children: (result: { data: T | undefined; loading: boolean }) => ReactNode
}) {
  const { data, loading, failed } = useInsights(fetcher, period)
  return failed ? <InsightsError /> : children({ data, loading })
}
