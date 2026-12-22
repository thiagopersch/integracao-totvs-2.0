import { Suspense } from "react"
import { listUsers } from "@/queries/admin/users"
import { listRolesForAssignment } from "@/queries/admin/roles"
import { listAllClientsForAssignment } from "@/actions/admin/clients"
import { listAllBranchesForAssignment } from "@/actions/admin/users"
import { UsersTable } from "@/components/shared/users-table"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { getRequestContext } from "@/lib/tenant"
import { hasPermission } from "@/lib/permissions"

export default function UsersPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <UsersContent searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function UsersContent({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const params = await searchParams
  const { organizationId, permissions, role, allowedClientIds } = await getRequestContext()
  const canAssignClients = hasPermission(permissions, "users", "update")

  const [{ data, meta }, clients, branches, roles] = await Promise.all([
    listUsers(
      {
        page: Number(params.page) || 1,
        pageSize: Number(params.pageSize) || 10,
        search: params.search,
        sort: params.sort
          ? { field: params.sort.split(":")[0], direction: params.sort.split(":")[1] as "asc" | "desc" }
          : undefined,
        filters: params.status || params.role ? { status: params.status, role: params.role } : undefined,
      },
      organizationId,
      { role, allowedClientIds }
    ),
    canAssignClients ? listAllClientsForAssignment() : Promise.resolve([]),
    canAssignClients ? listAllBranchesForAssignment() : Promise.resolve([]),
    canAssignClients ? listRolesForAssignment(organizationId, permissions, role === "ADMIN") : Promise.resolve([]),
  ])

  return <UsersTable data={data} meta={meta} clients={clients} branches={branches} roles={roles} canReleaseRecords={role === "ADMIN"} />
}
