import { Suspense } from "react"
import { listUsableRubeusCredentials } from "@/actions/admin/rubeus-credentials"
import { listCrmTargets } from "@/actions/rubeus-crm"
import { listRubeusClients } from "@/actions/rubeus-history"
import { CrmRequests } from "@/components/rubeus-crm/crm-requests"
import { MigrationPendingNotice } from "@/components/shared/migration-pending-notice"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { isMissingTableError, logMigrationPending } from "@/lib/prisma-errors"

export default function CrmRequestsPage() {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <CrmRequestsContent />
      </Suspense>
    </div>
  )
}

async function CrmRequestsContent() {
  let data: [Awaited<ReturnType<typeof listCrmTargets>>, Awaited<ReturnType<typeof listUsableRubeusCredentials>>]
  try {
    data = await Promise.all([listCrmTargets(), listUsableRubeusCredentials()])
  } catch (error) {
    if (!isMissingTableError(error)) throw error
    logMigrationPending("Requisições CRM", error)
    return <MigrationPendingNotice feature="As requisições ao CRM Rubeus" />
  }
  return <CrmRequests targets={data[0]} clients={await listRubeusClients()} accounts={data[1]} />
}
