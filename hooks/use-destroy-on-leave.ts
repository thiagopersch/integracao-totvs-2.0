"use client"

import { useEffect, useRef } from "react"
import { flushSync } from "react-dom"

/**
 * Signal of the current visit: aborted when the user leaves, so loops that keep calling Rubeus
 * with the page's credentials stop.
 */
export function useLeaveSignal() {
  const controller = useRef<AbortController | null>(null)
  useDestroyOnLeave(() => {
    controller.current?.abort()
    controller.current = null
  })
  return () => (controller.current ??= new AbortController()).signal
}

/**
 * Runs `destroy` when the user leaves the page, to wipe credentials held in memory:
 * - effect cleanup: unmount, and also a route that is merely hidden — with `cacheComponents` the
 *   page you leave stays mounted with its state;
 * - `pagehide`: reload, tab close and the browser's back/forward cache.
 * `destroy` must be safe to call more than once.
 */
export function useDestroyOnLeave(destroy: () => void) {
  const latest = useRef(destroy)
  useEffect(() => {
    latest.current = destroy
  })
  useEffect(() => {
    // Applied before the browser freezes the page into its back/forward cache.
    const onPageHide = () => flushSync(() => latest.current())
    window.addEventListener("pagehide", onPageHide)
    return () => {
      window.removeEventListener("pagehide", onPageHide)
      latest.current()
    }
  }, [])
}
