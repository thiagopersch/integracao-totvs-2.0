import { Suspense } from "react"
import { listDepartments } from "@/queries/departments"
import { DepartmentTable } from "@/components/shared/department-table"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { getCurrentOrganizationId } from "@/lib/tenant"
import { listAllClients } from "@/actions/admin/clients"
import { listAllRequesters } from "@/actions/requesters"
import { listAllBranches } from "@/actions/branches"

export default function DepartmentsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <DepartmentsContent searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function DepartmentsContent({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const params = await searchParams
  const organizationId = await getCurrentOrganizationId()
  const [{ data, meta }, clients, requesters, branches] = await Promise.all([listDepartments({
    page: Number(params.page) || 1,
    pageSize: Number(params.pageSize) || 10,
    search: params.search,
    sort: params.sort ? { field: params.sort.split(":")[0], direction: params.sort.split(":")[1] as "asc" | "desc" } : undefined,
  }, organizationId, params.clientId ? params.clientId.split(",") : [], params.branchId ? params.branchId.split(",") : []), listAllClients(), listAllRequesters(), listAllBranches()])

  return <DepartmentTable data={data} meta={meta} clients={clients} requesters={requesters} branches={branches} />
}
