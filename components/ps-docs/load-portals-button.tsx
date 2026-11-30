"use client"

import { Building2, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"

/** "Carregar portais" action shared by the Rubeus tools — full width below 768px. */
export function LoadPortalsButton({
  onClick,
  loading,
  disabled,
  count,
}: {
  onClick: () => void
  loading: boolean
  disabled?: boolean
  /** Number of loaded portals; `null`/`undefined` while none were loaded yet. */
  count?: number | null
}) {
  const loaded = count != null
  return (
    <div className="flex w-full flex-col gap-1 md:w-auto md:flex-row md:flex-wrap md:items-center md:gap-2">
      <Button variant="outline" onClick={onClick} disabled={disabled || loading} className="w-full md:w-auto">
        {loading ? <Loader2 className="size-4 animate-spin" /> : <Building2 className="size-4" />}
        {loaded ? "Recarregar portais" : "Carregar portais"}
      </Button>
      {loaded && <span className="text-sm text-muted-foreground">{count} portal(is) ativo(s)</span>}
    </div>
  )
}
