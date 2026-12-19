"use client"

import * as React from "react"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { isDiscardButton, isEditRole, isSearchField } from "@/lib/discard-guard"

/** The paper elements a guard belongs to; events from another (nested) one are not ours. */
const OWNER_SELECTOR = '[data-slot="dialog-content"],[data-slot="sheet-content"],[data-slot="alert-dialog-content"]'

type Options = {
  open: boolean
  /** Explicit state from the caller (e.g. react-hook-form `isDirty`); wins over auto-detection. */
  dirty?: boolean
}

/**
 * Global "discard changes?" rule for modals: once the user typed or ticked something inside the
 * dialog/sheet, closing it (X, outside click, Esc, or a "Cancelar"/"Fechar" button) asks first.
 * Nothing typed (or a read-only dialog) closes straight away. Search/filter boxes and anything
 * under `[data-no-dirty]` do not count as edits; `[data-no-discard-guard]` buttons never ask.
 */
export function useDiscardGuard({ open, dirty: dirtyProp }: Options) {
  const [autoDirty, setAutoDirty] = React.useState(false)
  const [wasOpen, setWasOpen] = React.useState(open)
  // Every opening starts clean (state reset during render, not in an effect).
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setAutoDirty(false)
  }
  const dirty = dirtyProp ?? autoDirty
  const dirtyRef = React.useRef(dirty)
  React.useEffect(() => {
    dirtyRef.current = dirty
  })

  const [pending, setPending] = React.useState<(() => void) | null>(null)
  const bypass = React.useRef(false)

  /** Runs `close` now, or after the user confirms when there are unsaved changes. */
  const requestClose = React.useCallback((close: () => void) => {
    if (!dirtyRef.current) close()
    else setPending(() => close)
  }, [])

  const markDirty = React.useCallback((event: React.SyntheticEvent<HTMLElement>) => {
    if (dirtyRef.current) return
    const target = event.target as HTMLElement | null
    if (!target || typeof target.closest !== "function") return
    const owner = target.closest(OWNER_SELECTOR)
    if (owner && owner !== event.currentTarget) return
    if (target.closest("[data-no-dirty]")) return
    const field = target as HTMLInputElement
    if (field.readOnly) return
    if (
      isSearchField({
        type: field.getAttribute("type"),
        placeholder: field.getAttribute("placeholder"),
        ariaLabel: field.getAttribute("aria-label"),
        name: field.getAttribute("name"),
        role: field.getAttribute("role"),
      })
    )
      return
    setAutoDirty(true)
  }, [])

  const onClickCapture = React.useCallback((event: React.MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement | null
    if (!target || typeof target.closest !== "function") return
    if (bypass.current) {
      bypass.current = false
      return
    }
    const owner = target.closest(OWNER_SELECTOR)
    const ours = !owner || owner === event.currentTarget

    // Custom controls (MUI Checkbox/Switch/Select options, even in a portaled menu) edit values.
    const control = target.closest<HTMLElement>("[role]")
    const role = control?.getAttribute("role")
    // MUI X date pickers render each day as <button role="gridcell">.
    const edits = isEditRole(role) || (role === "gridcell" && control?.tagName === "BUTTON")
    if (ours && control && edits && !control.closest("[data-no-dirty]")) {
      setAutoDirty(true)
      return
    }

    if (!dirtyRef.current || owner !== event.currentTarget) return
    const button = target.closest<HTMLElement>('button,[role="button"],a')
    if (!button || button.closest("[data-no-discard-guard]")) return
    if (button.hasAttribute("disabled") || button.getAttribute("aria-disabled") === "true") return
    if (
      !isDiscardButton({
        text: button.textContent,
        ariaLabel: button.getAttribute("aria-label"),
        type: button.getAttribute("type"),
        explicit: button.hasAttribute("data-discard"),
      })
    )
      return
    // Hold the click; replay it on the same button once the user confirms.
    event.preventDefault()
    event.stopPropagation()
    setPending(() => () => {
      bypass.current = true
      button.click()
    })
  }, [])

  const paperProps = React.useMemo(
    () => ({ onInputCapture: markDirty, onChangeCapture: markDirty, onClickCapture }),
    [markDirty, onClickCapture]
  )

  const confirm = (
    <DiscardConfirmDialog
      open={pending !== null}
      onOpenChange={(next) => !next && setPending(null)}
      onConfirm={() => {
        const action = pending
        setPending(null)
        setAutoDirty(false)
        dirtyRef.current = false
        action?.()
      }}
    />
  )

  return { dirty, requestClose, paperProps, confirm }
}

/** The one wording used for every "discard changes?" question (modals and pages). */
export function DiscardConfirmDialog({
  open,
  onOpenChange,
  onConfirm,
  loading = false,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
  /** Leaving is in progress (navigation pending): spinner on "Descartar", dialog cannot be dismissed. */
  loading?: boolean
}) {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Descartar alterações?"
      description="As alterações não salvas serão perdidas. Deseja realmente sair?"
      cancelLabel="Continuar editando"
      confirmLabel="Descartar"
      loading={loading}
      loadingLabel="Saindo..."
      variant="destructive"
      onConfirm={onConfirm}
    />
  )
}
