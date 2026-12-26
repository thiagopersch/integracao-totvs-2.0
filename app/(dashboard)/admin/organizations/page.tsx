import { Suspense } from "react"
import { NewOrganizationButton } from "@/components/organizations/organization-actions"
import { OrganizationsTable } from "@/components/organizations/organizations-table"
import { PageHeader } from "@/components/shared/page-header"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { requirePlatformAdmin } from "@/lib/platform-admin"
import { organizationDataService } from "@/services/organization-data.service"

export default function OrganizationsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function Content({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requirePlatformAdmin()
  const params = await searchParams
  const [field, direction] = (params.sort ?? "").split(":")
  const { data, meta } = await organizationDataService.list({
    page: Number(params.page) || 1,
    pageSize: Number(params.pageSize) || 10,
    search: params.search,
    sort: field ? { field, direction: direction as "asc" | "desc" } : undefined,
  })
  return (
    <>
      <PageHeader title="Organizações" description="Todas as organizações do sistema. Clique em uma para ver os dados dela (somente leitura).">
        <NewOrganizationButton />
      </PageHeader>
      <OrganizationsTable data={data} meta={meta} />
    </>
  )
}
