"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { DiscardConfirmDialog } from "@/components/ui/discard-guard"

/**
 * "Discard changes?" for edit pages: wrap every way out (Voltar, Cancelar…) in `guard(action)`
 * and render `confirm`. With unsaved changes it asks first, and the browser's own prompt covers
 * reload and tab close. Without changes the action runs straight away.
 */
export function useLeaveGuard(dirty: boolean) {
  const [pending, setPending] = useState<(() => void) | null>(null)
  const dirtyRef = useRef(dirty)
  useEffect(() => {
    dirtyRef.current = dirty
  })

  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [dirty])

  const guard = useCallback((action: () => void) => {
    if (!dirtyRef.current) action()
    else setPending(() => action)
  }, [])

  const confirm = (
    <DiscardConfirmDialog
      open={pending !== null}
      onOpenChange={(next) => !next && setPending(null)}
      onConfirm={() => {
        const action = pending
        setPending(null)
        dirtyRef.current = false
        action?.()
      }}
    />
  )

  return { guard, confirm }
}
