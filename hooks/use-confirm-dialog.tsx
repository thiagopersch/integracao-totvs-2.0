"use client"

import { useRef, useState } from "react"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"

interface ConfirmOptions {
  title: string
  description: string
  confirmLabel?: string
  variant?: "default" | "destructive"
}

/**
 * `await confirm({...})` with the app's ConfirmDialog instead of the browser's `window.confirm`
 * (unstyled, blocks the page, can't be themed). Render `dialog` once in the component.
 */
export function useConfirmDialog() {
  const [options, setOptions] = useState<ConfirmOptions | null>(null)
  const resolver = useRef<((ok: boolean) => void) | null>(null)

  function settle(ok: boolean) {
    resolver.current?.(ok)
    resolver.current = null
    setOptions(null)
  }

  function confirm(next: ConfirmOptions): Promise<boolean> {
    resolver.current?.(false)
    setOptions(next)
    return new Promise((resolve) => {
      resolver.current = resolve
    })
  }

  const dialog = (
    <ConfirmDialog
      open={options !== null}
      onOpenChange={(open) => !open && settle(false)}
      title={options?.title ?? ""}
      description={options?.description ?? ""}
      confirmLabel={options?.confirmLabel}
      variant={options?.variant ?? "destructive"}
      onConfirm={() => settle(true)}
    />
  )

  return { confirm, dialog }
}
