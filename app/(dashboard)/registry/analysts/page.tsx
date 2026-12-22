import { Suspense } from "react"
import { listAnalysts } from "@/queries/analysts"
import { AnalystTable } from "@/components/shared/analyst-table"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { getRequestContext } from "@/lib/tenant"
import { listAllClients } from "@/actions/admin/clients"
import { listAllBranches } from "@/actions/branches"
import { listAllRequesters } from "@/actions/requesters"
import { RegistrySyncBoundary } from "@/components/shared/registry-sync-boundary"

export default function AnalystsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <AnalystsContent searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function AnalystsContent({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const params = await searchParams
  const { organizationId, allowedClientIds } = await getRequestContext()
  const csv = (value?: string) => (value ? value.split(",").filter(Boolean) : [])
  const [{ data, meta }, clients, branches, requesters] = await Promise.all([listAnalysts({
    page: Number(params.page) || 1,
    pageSize: Number(params.pageSize) || 10,
    search: params.search,
    sort: params.sort ? { field: params.sort.split(":")[0], direction: params.sort.split(":")[1] as "asc" | "desc" } : undefined,
    filters: params.status ? { status: params.status } : undefined,
  }, organizationId, allowedClientIds, { clientIds: csv(params.clientId), branchIds: csv(params.branchId), requesterIds: csv(params.requesterId) }),
    listAllClients(),
    listAllBranches(),
    listAllRequesters(),
  ])

  return (
    <>
      <AnalystTable data={data} meta={meta} clients={clients} branches={branches} requesters={requesters} />
      <RegistrySyncBoundary organizationId={organizationId} keys={["analysts", "clients", "branches", "requesters"]} />
    </>
  )
}
