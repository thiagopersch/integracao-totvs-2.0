import { Suspense } from "react"
import { notFound } from "next/navigation"
import { getClientById } from "@/queries/admin/clients"
import { ClientStoredLogs } from "@/components/rubeus-logs/client-stored-logs"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { hasPermission } from "@/lib/permissions"
import { requirePermission } from "@/lib/rbac"

export default function ClientLogsPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <LogsContent params={params} />
      </Suspense>
    </div>
  )
}

async function LogsContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { organizationId, allowedClientIds, permissions } = await requirePermission("ps_log_analysis", "execute")
  if (!allowedClientIds.includes(id)) notFound()
  const client = await getClientById(id, organizationId, allowedClientIds)
  if (!client) notFound()
  return <ClientStoredLogs client={{ id: client.id, name: client.name, color: client.color }} canClear={hasPermission(permissions, "clients", "update")} />
}
