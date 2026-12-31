import { Suspense } from "react"
import { listCrmTargets } from "@/actions/rubeus-crm"
import { listRubeusClients } from "@/actions/rubeus-history"
import { CrmSearch } from "@/components/rubeus-crm/crm-search"
import { MigrationPendingNotice } from "@/components/shared/migration-pending-notice"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { isMissingTableError, logMigrationPending } from "@/lib/prisma-errors"

export default function CrmSearchPage() {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <CrmSearchContent />
      </Suspense>
    </div>
  )
}

async function CrmSearchContent() {
  let targets: Awaited<ReturnType<typeof listCrmTargets>>
  try {
    targets = await listCrmTargets()
  } catch (error) {
    if (!isMissingTableError(error)) throw error
    logMigrationPending("CRM Rubeus", error)
    return <MigrationPendingNotice feature="A consulta ao CRM Rubeus" />
  }
  return <CrmSearch targets={targets} clients={await listRubeusClients()} />
}
