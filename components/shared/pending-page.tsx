import { TableSkeleton } from "@/components/shared/table-skeleton"

/** Placeholder shown from the click until the destination route arrives. */
export function PendingPage() {
  return (
    <div className="p-4 md:p-6" role="status" aria-label="Carregando página">
      <TableSkeleton />
    </div>
  )
}
