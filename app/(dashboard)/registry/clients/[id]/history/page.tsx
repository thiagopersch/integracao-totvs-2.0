import { Suspense } from "react"
import { notFound } from "next/navigation"
import { getClientById } from "@/queries/admin/clients"
import { listClientRubeusGenerations } from "@/queries/rubeus-history"
import { ClientGenerationHistory } from "@/components/rubeus-history/client-generation-history"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { requirePermission } from "@/lib/rbac"
import { hasPermission } from "@/lib/permissions"
import { RUBEUS_TOOLS } from "@/lib/rubeus-history/tools"

export default function ClientHistoryPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <HistoryContent params={params} />
      </Suspense>
    </div>
  )
}

async function HistoryContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { organizationId, allowedClientIds, permissions } = await requirePermission("clients", "read")
  if (!allowedClientIds.includes(id)) notFound()
  const [client, generations] = await Promise.all([getClientById(id, organizationId, allowedClientIds), listClientRubeusGenerations(id, organizationId)])
  if (!client) notFound()

  // Only tools the user can run are shown (reopening an entry needs the same grant).
  const tools = RUBEUS_TOOLS.filter((t) => hasPermission(permissions, t.resource, "execute")).map((t) => t.tool)
  return (
    <ClientGenerationHistory
      client={{ id: client.id, name: client.name, color: client.color }}
      tools={tools}
      generations={generations.filter((g) => tools.includes(g.tool)).map((g) => ({ ...g, createdAt: g.createdAt.toISOString(), userName: g.user?.name ?? null }))}
    />
  )
}
