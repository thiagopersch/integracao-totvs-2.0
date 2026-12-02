"use client"

import { useEffect, useState } from "react"
import type { Period } from "@/lib/period"

type Fetcher<T> = (period: Period | null) => Promise<T>

/** Same horizon as the server's `aggregates` stale window (60s): going back to a tab inside it reuses what was loaded. */
const CLIENT_TTL_MS = 60_000
const memory = new WeakMap<object, Map<string, { at: number; data: unknown }>>()

function readCache<T>(fetcher: Fetcher<T>, key: string): T | undefined {
  const entry = memory.get(fetcher)?.get(key)
  return entry && Date.now() - entry.at < CLIENT_TTL_MS ? (entry.data as T) : undefined
}

function writeCache<T>(fetcher: Fetcher<T>, key: string, data: T) {
  const perFetcher = memory.get(fetcher) ?? new Map()
  perFetcher.set(key, { at: Date.now(), data })
  memory.set(fetcher, perFetcher)
}

/**
 * Loads one section's insights through a Server Action when it mounts and whenever the period
 * changes. `loading` is true until the response for the CURRENT period arrives, so charts show
 * their own skeleton (never the whole page) while a new period loads. Responses are kept for a
 * minute in memory, so leaving a tab and coming back doesn't flash skeletons or hit the server.
 */
export function useInsights<T>(fetcher: Fetcher<T>, period: Period | null) {
  const year = period?.year
  const month = period?.month
  const key = `${year ?? ""}-${month ?? ""}`
  const [state, setState] = useState<{ key: string; data?: T; failed?: boolean }>(() => {
    const cached = readCache(fetcher, key)
    return cached !== undefined ? { key, data: cached } : { key: "" }
  })

  useEffect(() => {
    let alive = true
    const cached = readCache(fetcher, key)
    const request =
      cached !== undefined
        ? Promise.resolve(cached)
        : fetcher(year ? { year, month } : null).then((data) => {
            writeCache(fetcher, key, data)
            return data
          })
    request.then((data) => alive && setState({ key, data })).catch(() => alive && setState({ key, failed: true }))
    return () => {
      alive = false
    }
  }, [fetcher, year, month, key])

  const loading = state.key !== key
  return { data: state.data, loading, failed: !loading && !!state.failed }
}
