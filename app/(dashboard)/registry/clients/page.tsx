import { Suspense } from "react"
import { listClients } from "@/queries/admin/clients"
import { listClientIdsMissingContractType } from "@/queries/contracts"
import { ClientTable } from "@/components/shared/client-table"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { getRequestContext } from "@/lib/tenant"
import { listAllBranches } from "@/actions/branches"
import { listAllRequesters } from "@/actions/requesters"
import { listAllClients } from "@/actions/admin/clients"
import { RegistrySyncBoundary } from "@/components/shared/registry-sync-boundary"

export default function ClientsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <ClientsContent searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function ClientsContent({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const params = await searchParams
  const { organizationId, allowedClientIds } = await getRequestContext()
  const filters: Record<string, string> = {}
  if (params.status) filters.status = params.status
  if (params.favorite) filters.favorite = params.favorite
  if (params.hasImage) filters.hasImage = params.hasImage

  const csv = (value?: string) => (value ? value.split(",").filter(Boolean) : [])
  const [pendingContractClientIds, { data, meta }, branches, requesters, allClients] = await Promise.all([
    listClientIdsMissingContractType(organizationId, allowedClientIds),
    listClients({
    page: Number(params.page) || 1,
    pageSize: Number(params.pageSize) || 10,
    search: params.search,
    sort: params.sort ? { field: params.sort.split(":")[0], direction: params.sort.split(":")[1] as "asc" | "desc" } : undefined,
    filters: Object.keys(filters).length ? filters : undefined,
  }, organizationId, allowedClientIds, { branchIds: csv(params.branchId), requesterIds: csv(params.requesterId) }),
    listAllBranches(),
    listAllRequesters(),
    listAllClients(),
  ])

  return (
    <>
      <ClientTable data={data} meta={meta} pendingContractClientIds={pendingContractClientIds} branches={branches} allClients={allClients} requesters={requesters} />
      <RegistrySyncBoundary organizationId={organizationId} keys={["clients", "branches", "requesters"]} />
    </>
  )
}
