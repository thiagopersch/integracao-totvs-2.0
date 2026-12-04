import { TableSkeleton } from "@/components/shared/table-skeleton"

export default function DashboardLoading() {
  return (
    <div className="p-4 md:p-6">
      <TableSkeleton />
    </div>
  )
}
