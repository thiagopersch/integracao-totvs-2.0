"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { CalendarErrorCode } from "@/lib/google-calendar/types"

export class AgendaApiError extends Error {
  constructor(
    message: string,
    readonly code?: CalendarErrorCode
  ) {
    super(message)
  }
}

/** The Agenda routes: a GET without `body`, a POST with it. Nothing is cached anywhere. */
export async function agendaFetch<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/agenda/${path}`, {
    signal,
    cache: "no-store",
    ...(body === undefined
      ? {}
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok || !payload) {
    throw new AgendaApiError(payload?.error ?? "Não foi possível falar com o servidor", payload?.code)
  }
  return payload as T
}

type State<T> = { key: string; run: number; data?: T; error?: AgendaApiError }

/**
 * Data kept only in memory. `loading` is true while there is nothing for the current `key` (show a
 * skeleton); `reload` fetches the same key again keeping what is on screen. A `null` key waits.
 */
export function useAgendaData<T>(key: string | null, load: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<State<T>>({ key: "", run: 0 })
  const [run, setRun] = useState(0)
  const loadRef = useRef(load)
  useEffect(() => {
    loadRef.current = load
  })

  useEffect(() => {
    if (key === null) return
    const controller = new AbortController()
    loadRef.current(controller.signal).then(
      (data) => !controller.signal.aborted && setState({ key, run, data }),
      (error: Error) =>
        !controller.signal.aborted &&
        setState({ key, run, error: error instanceof AgendaApiError ? error : new AgendaApiError(error.message) })
    )
    return () => controller.abort()
  }, [key, run])

  const current = key !== null && state.key === key
  return {
    data: current ? state.data : undefined,
    error: current ? state.error : undefined,
    loading: key !== null && !current,
    refreshing: current && state.run !== run,
    reload: useCallback(() => setRun((value) => value + 1), []),
  }
}
