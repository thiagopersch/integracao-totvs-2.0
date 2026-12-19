"use client"

import { useCallback, useEffect, useRef, useState, useTransition } from "react"
import { DiscardConfirmDialog } from "@/components/ui/discard-guard"

type Options = {
  /**
   * Throws the draft away (reset the form / local state to what was loaded). Runs when the user
   * confirms "Descartar", before the action. Required in practice on pages: with Cache Components
   * Next keeps the page you left alive (`<Activity>`), so without a reset the discarded draft
   * (and its "unsaved changes" state) is still there when the user comes back to it.
   */
  onDiscard?: () => void
}

/**
 * "Discard changes?" for edit pages: wrap every way out (Voltar, Cancelar…) in `guard(action)`
 * and render `confirm`. With unsaved changes it asks first, and the browser's own prompt covers
 * reload and tab close. Without changes the action runs straight away.
 *
 * Confirming resets the draft (`onDiscard`) and runs the action inside a transition: the dialog
 * stays open on "Saindo…" until the navigation has actually happened, so a slow route never looks
 * like the button did nothing.
 */
export function useLeaveGuard(dirty: boolean, { onDiscard }: Options = {}) {
  const [pending, setPending] = useState<(() => void) | null>(null)
  const [leaving, startLeaving] = useTransition()
  const confirmedRef = useRef(false)
  const dirtyRef = useRef(dirty)
  const onDiscardRef = useRef(onDiscard)
  useEffect(() => {
    dirtyRef.current = dirty
    onDiscardRef.current = onDiscard
  })

  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [dirty])

  // The transition ended (route committed, or the action finished): now the dialog can go.
  useEffect(() => {
    if (leaving || !confirmedRef.current) return
    confirmedRef.current = false
    setPending(null)
  }, [leaving])

  const guard = useCallback((action: () => void) => {
    if (!dirtyRef.current) action()
    else setPending(() => action)
  }, [])

  const confirm = (
    <DiscardConfirmDialog
      open={pending !== null}
      onOpenChange={(next) => !next && setPending(null)}
      loading={leaving}
      onConfirm={() => {
        const action = pending
        if (!action) return
        dirtyRef.current = false
        confirmedRef.current = true
        onDiscardRef.current?.()
        startLeaving(() => action())
      }}
    />
  )

  return { guard, confirm }
}
