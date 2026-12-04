import { Suspense } from "react"
import { notFound } from "next/navigation"
import { ClientMeetings } from "@/components/agenda/client-meetings"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { hasPermission } from "@/lib/permissions"
import { requirePermission } from "@/lib/rbac"
import { getClientById } from "@/queries/admin/clients"

export default function ClientMeetingsPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <MeetingsContent params={params} />
      </Suspense>
    </div>
  )
}

async function MeetingsContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { organizationId, allowedClientIds, permissions } = await requirePermission("clients", "read")
  if (!hasPermission(permissions, "agenda", "read") || !allowedClientIds.includes(id)) notFound()
  const client = await getClientById(id, organizationId, allowedClientIds)
  if (!client) notFound()
  return <ClientMeetings client={{ id: client.id, name: client.name }} />
}
