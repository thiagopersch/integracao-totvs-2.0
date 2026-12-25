import { Suspense } from "react"
import { FormMonitorTable } from "@/components/rubeus/form-monitor-table"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { prisma } from "@/lib/prisma"
import { requirePermission } from "@/lib/rbac"

async function Monitors() {
  const { organizationId } = await requirePermission("form_monitors", "manage")
  const monitors = await prisma.formMonitor.findMany({ where: { organizationId }, orderBy: [{ enabled: "desc" }, { name: "asc" }] })
  return <FormMonitorTable monitors={monitors} />
}

export default function FormMonitorPage() {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Monitors />
    </Suspense>
  )
}
