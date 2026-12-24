import { Suspense } from "react"
import { RequestsTable } from "@/components/client-requests/requests-table"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { requirePermission } from "@/lib/rbac"
import { clientRequestService } from "@/services/client-request.service"

async function Requests() {
  const { organizationId, allowedClientIds } = await requirePermission("client_requests", "read")
  return <RequestsTable data={await clientRequestService.listForTeam(organizationId, allowedClientIds)} />
}

export default function ClientRequestsPage() {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Requests />
    </Suspense>
  )
}
