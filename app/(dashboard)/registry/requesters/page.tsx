import { Suspense } from "react"
import { listRequesters } from "@/queries/requesters"
import { RequesterTable } from "@/components/shared/requester-table"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { getRequestContext } from "@/lib/tenant"
import { registryScopeOf } from "@/lib/registry-scope"
import { listAllClients } from "@/actions/admin/clients"
import { listAllBranches } from "@/actions/branches"
import { RegistrySyncBoundary } from "@/components/shared/registry-sync-boundary"

export default function RequestersPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <RequestersContent searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function RequestersContent({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const params = await searchParams
  const ctx = await getRequestContext()
  const [{ data, meta }, clients, branches] = await Promise.all([listRequesters({
    page: Number(params.page) || 1,
    pageSize: Number(params.pageSize) || 10,
    search: params.search,
    sort: params.sort ? { field: params.sort.split(":")[0], direction: params.sort.split(":")[1] as "asc" | "desc" } : undefined,
    filters: params.status ? { status: params.status } : undefined,
  }, ctx.organizationId, registryScopeOf(ctx), params.branchId ? params.branchId.split(",") : [], params.clientId ? params.clientId.split(",") : []), listAllClients(), listAllBranches()])

  return (
    <>
      <RequesterTable data={data} meta={meta} clients={clients} branches={branches} />
      <RegistrySyncBoundary organizationId={ctx.organizationId} keys={["requesters", "clients", "branches", "departments"]} />
    </>
  )
}
