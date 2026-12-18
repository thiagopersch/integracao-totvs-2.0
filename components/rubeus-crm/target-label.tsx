import { ColorBadge } from "@/components/shared/color-badge"

/** Option of a client/channel select: the client as a badge in its registered color, then the detail. */
export function TargetLabel({ clientName, color, detail }: { clientName: string; color: string; detail?: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <ColorBadge label={clientName} color={color} solid className="max-w-full" />
      {detail && <span className="truncate text-sm">{detail}</span>}
    </span>
  )
}
