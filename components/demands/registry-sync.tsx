"use client"

import { useEffect, useRef, startTransition } from "react"
import { useRouter } from "next/navigation"

const MIN_GAP_MS = 60_000

/**
 * Silent check that the registries the demand form lists (clients, setores, solicitantes, analistas…)
 * are up to date. On mount, and when the tab regains focus (at most once a minute), it asks the server
 * whether anything changed since the page was rendered; if so the server expires those caches and this
 * refreshes the page inside a transition — the current screen stays as it is, no skeleton, no spinner.
 * Nothing changed → nothing happens. Paused while a dialog is open so options never swap under the user.
 */
export function RegistrySync({ signature, paused }: { signature: Record<string, string>; paused: boolean }) {
  const router = useRouter()
  const serialized = JSON.stringify(signature)
  const lastCheck = useRef(0)
  // A signature we already refreshed for: if the cache still serves the old data, don't loop.
  const refreshedFor = useRef<string | null>(null)
  const pausedRef = useRef(paused)
  const checkRef = useRef<((force?: boolean) => Promise<void>) | null>(null)
  const wasPaused = useRef(paused)
  useEffect(() => {
    pausedRef.current = paused
    // A dialog just closed: run the check that was held back.
    if (wasPaused.current && !paused) void checkRef.current?.(true)
    wasPaused.current = paused
  }, [paused])

  useEffect(() => {
    let controller: AbortController | null = null

    async function check(force = false) {
      if (pausedRef.current || refreshedFor.current === serialized) return
      const now = Date.now()
      if (!force && now - lastCheck.current < MIN_GAP_MS) return
      lastCheck.current = now
      controller?.abort()
      controller = new AbortController()
      try {
        const response = await fetch(`/api/registries/fingerprint?s=${encodeURIComponent(serialized)}`, { signal: controller.signal, cache: "no-store" })
        if (!response.ok) return
        const { changed } = (await response.json()) as { changed: string[] }
        if (!changed.length || pausedRef.current) return
        refreshedFor.current = serialized
        startTransition(() => router.refresh())
      } catch {
        // Offline or cancelled: the next check tries again.
      }
    }

    checkRef.current = check
    void check(true)
    const onVisible = () => {
      if (document.visibilityState === "visible") void check()
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      controller?.abort()
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [serialized, router])

  return null
}
