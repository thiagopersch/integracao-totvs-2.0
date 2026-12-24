import { Suspense } from "react"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { WorkloadTable } from "@/components/workload/workload-table"
import { getDemandAnalystScope } from "@/lib/demand-scope"
import { requirePermission } from "@/lib/rbac"
import { monthRange } from "@/lib/workload"
import { workloadService } from "@/services/workload.service"

async function Workload({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const [params, ctx] = await Promise.all([searchParams, requirePermission("workload", "read")])
  const { month, from, to } = monthRange(params.month)
  const data = await workloadService.list(ctx.organizationId, ctx.allowedClientIds, from, to, await getDemandAnalystScope(ctx))
  return <WorkloadTable month={month} data={data} />
}

export default function WorkloadPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Workload searchParams={searchParams} />
    </Suspense>
  )
}
