"use client"

import * as React from "react"

/**
 * Motion shared by Dialog and AlertDialog. The paper's rise/scale on open and close is CSS
 * (`data-state`, app/globals.css); this module covers what CSS can't: maximize/restore, and keeping
 * the content in place while the dialog animates out.
 */

/** Backdrop fade, in step with the paper's CSS animation. */
export const DIALOG_DURATION = { enter: 260, exit: 180 }
const SIZE_DURATION = 300
const SIZE_ANIMATION_ID = "dialog-size"

/**
 * While closing, keeps showing what the dialog had: parents often clear the record (or unmount the
 * form) the moment it closes, which would empty and resize the dialog mid-animation.
 */
export const FrozenWhileClosed = React.memo(
  function FrozenWhileClosed({ children }: { open: boolean; children: React.ReactNode }) {
    return <>{children}</>
  },
  // "Equal" props skip the render, so the last open content stays.
  (_previous, next) => !next.open
)

const DialogPresenceContext = React.createContext(true)

/** False while a surrounding `DialogPresence` is animating out. */
export function useDialogPresence() {
  return React.useContext(DialogPresenceContext)
}

/**
 * For dialogs that must be mounted fresh on every opening (`{target && <XDialog open … />}`): keeps
 * the dialog mounted, with the content it had, until its closing animation ends.
 */
export function DialogPresence({ open, children }: { open: boolean; children: React.ReactNode }) {
  const [mounted, setMounted] = React.useState(open)
  if (open && !mounted) setMounted(true)

  React.useEffect(() => {
    if (open || !mounted) return
    const timer = window.setTimeout(() => setMounted(false), DIALOG_DURATION.exit + 40)
    return () => window.clearTimeout(timer)
  }, [open, mounted])

  if (!open && !mounted) return null
  return (
    <DialogPresenceContext.Provider value={open}>
      <FrozenWhileClosed open={open}>{children}</FrozenWhileClosed>
    </DialogPresenceContext.Provider>
  )
}

/**
 * Animates the paper from its previous box to the new one when `size` changes (maximize / restore) —
 * CSS can't transition from `width: auto`. Returns the paper's ref.
 */
export function useDialogSizeTransition(size: string) {
  const [node, setNode] = React.useState<HTMLDivElement | null>(null)
  const lastBox = React.useRef<{ width: number; height: number } | null>(null)
  const lastSize = React.useRef(size)

  React.useEffect(() => {
    if (!node) return
    // Runs after layout, so right after a size change `lastBox` still holds the previous box.
    const observer = new ResizeObserver(() => {
      lastBox.current = { width: node.offsetWidth, height: node.offsetHeight }
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [node])

  React.useLayoutEffect(() => {
    if (lastSize.current === size) return
    lastSize.current = size
    const from = lastBox.current
    if (!node || !from || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    // Toggled again mid-way: start over from the box on screen (`from`) to the final one.
    node.getAnimations().forEach((animation) => animation.id === SIZE_ANIMATION_ID && animation.cancel())
    const frame = (box: { width: number; height: number }): Keyframe => ({
      width: `${box.width}px`,
      height: `${box.height}px`,
      // The size classes' limits would otherwise clamp the in-between values.
      minWidth: "0px",
      minHeight: "0px",
      maxWidth: "none",
      maxHeight: "none",
    })
    node.animate([frame(from), frame({ width: node.offsetWidth, height: node.offsetHeight })], {
      id: SIZE_ANIMATION_ID,
      duration: SIZE_DURATION,
      easing: "cubic-bezier(0.2, 0, 0, 1)",
    })
  }, [node, size])

  return setNode
}
