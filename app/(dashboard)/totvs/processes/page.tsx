import { Suspense } from "react"
import { listProcesses } from "@/queries/admin/processes"
import { listAllTbcs } from "@/actions/admin/tbcs"
import { listAllClients } from "@/actions/admin/clients"
import { ProcessTable } from "@/components/shared/process-table"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { getCurrentOrganizationId } from "@/lib/tenant"

export default function ProcessesPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <ProcessesContent searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function ProcessesContent({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const params = await searchParams
  const organizationId = await getCurrentOrganizationId()
  const [{ data, meta }, tbcs, clients] = await Promise.all([
    listProcesses({
      page: Number(params.page) || 1,
      pageSize: Number(params.pageSize) || 10,
      search: params.search,
      sort: params.sort ? { field: params.sort.split(":")[0], direction: params.sort.split(":")[1] as "asc" | "desc" } : undefined,
      filters: params.status ? { status: params.status } : undefined,
    }, organizationId),
    listAllTbcs(),
    listAllClients(),
  ])

  return (
    <ProcessTable
      data={data}
      meta={meta}
      clients={clients.map((c) => ({ id: c.id, name: c.name }))}
      tbcs={tbcs.map((t) => ({ id: t.id, name: t.name, clientId: t.clientId }))}
    />
  )
}
