import { Suspense } from "react"
import { notFound } from "next/navigation"
import { listAllBranches } from "@/actions/branches"
import { ClientDashboard } from "@/components/clients/dashboard/client-dashboard"
import { StatCardsSkeleton } from "@/components/shared/skeletons"
import { hasPermission } from "@/lib/permissions"
import { requirePermission } from "@/lib/rbac"
import { getClientById } from "@/queries/admin/clients"

export default function ClientDashboardPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense
      fallback={
        <div className="p-4 md:p-6">
          <StatCardsSkeleton />
        </div>
      }
    >
      <DashboardContent params={params} />
    </Suspense>
  )
}

async function DashboardContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { organizationId, allowedClientIds, permissions } = await requirePermission("clients", "read")
  const can = (resource: string, action = "read") => hasPermission(permissions, resource, action)
  if (!can("client_dashboard", "view") || !allowedClientIds.includes(id)) notFound()
  const client = await getClientById(id, organizationId, allowedClientIds)
  if (!client || client.deletedAt) notFound()
  const branches = can("demands") ? (await listAllBranches()).filter((b) => b.clientId === client.id && b.status) : []

  return (
    <ClientDashboard
      // With cacheComponents a left route stays mounted: another client must not inherit this one's state.
      key={client.id}
      branches={branches.map((b) => ({ id: b.id, name: b.name }))}
      client={{
        id: client.id,
        name: client.name,
        image: client.image,
        color: client.color,
        status: client.status,
        linkCrm: client.linkCrm,
      }}
      access={{
        demands: can("demands"),
        contracts: can("contracts"),
        projects: can("projects"),
        finance: can("analysts") && can("contracts") && can("expenses"),
        integrations: can("soap", "history") || can("backups") || can("integrations", "execute") || can("share_links"),
        logs: can("ps_log_analysis", "execute"),
        agenda: can("agenda"),
      }}
    />
  )
}
