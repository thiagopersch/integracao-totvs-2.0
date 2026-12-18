import { Suspense } from "react"
import { registryScopeOf } from "@/lib/registry-scope"
import { listBranches } from "@/queries/branches"
import { BranchTable } from "@/components/shared/branch-table"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { getRequestContext } from "@/lib/tenant"
import { listAllClients } from "@/actions/admin/clients"
import { RegistrySyncBoundary } from "@/components/shared/registry-sync-boundary"

export default function BranchesPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <BranchesContent searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function BranchesContent({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const params = await searchParams
  const ctx = await getRequestContext()
  const [{ data, meta }, clients] = await Promise.all([
    listBranches(
      {
        page: Number(params.page) || 1,
        pageSize: Number(params.pageSize) || 10,
        search: params.search,
        sort: params.sort ? { field: params.sort.split(":")[0], direction: params.sort.split(":")[1] as "asc" | "desc" } : undefined,
        filters: params.status ? { status: params.status } : undefined,
      },
      ctx.organizationId,
      registryScopeOf(ctx),
      params.clientId ? params.clientId.split(",") : [],
    ),
    listAllClients(),
  ])

  return (
    <>
      <BranchTable data={data} meta={meta} clients={clients} />
      <RegistrySyncBoundary organizationId={ctx.organizationId} keys={["branches", "clients"]} />
    </>
  )
}
