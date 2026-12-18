import { Suspense } from "react"
import { listRoles } from "@/queries/admin/roles"
import { RoleTable } from "@/components/shared/role-table"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { getCurrentOrganizationId } from "@/lib/tenant"
import { RegistrySyncBoundary } from "@/components/shared/registry-sync-boundary"

export default function RolesPage() {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <RolesContent />
      </Suspense>
    </div>
  )
}

async function RolesContent() {
  const organizationId = await getCurrentOrganizationId()
  const roles = await listRoles(organizationId)

  return (
    <>
      <RoleTable data={roles} />
      <RegistrySyncBoundary organizationId={organizationId} keys={["roles"]} />
    </>
  )
}
