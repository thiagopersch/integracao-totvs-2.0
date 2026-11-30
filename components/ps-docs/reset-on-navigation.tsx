"use client"

import { Fragment, type ReactNode } from "react"
import { useRouter } from "next/navigation"

/**
 * With `cacheComponents`, a route you leave stays mounted (hidden) and keeps its state. The Rubeus
 * tools must start clean every time they are opened through a link/push, so the subtree is keyed by
 * `bfcacheId`: it changes on push/replace navigations and stays the same on back/forward,
 * `router.refresh()` and search-param-only changes.
 */
export function ResetOnNavigation({ children }: { children: ReactNode }) {
  const { bfcacheId } = useRouter()
  return <Fragment key={bfcacheId}>{children}</Fragment>
}
