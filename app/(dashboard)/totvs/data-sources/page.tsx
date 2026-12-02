import { Suspense } from "react"
import { listDataSources } from "@/queries/admin/data-sources"
import { getCachedActiveDataSourceCategories } from "@/queries/admin/data-source-categories"
import { DataSourceTable } from "@/components/shared/data-source-table"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { requirePermission } from "@/lib/rbac"

export default function DataSourcesPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <DataSourcesContent searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function DataSourcesContent({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const { organizationId } = await requirePermission("data_sources", "read")
  const params = await searchParams
  const filters = {
    status: params.status,
    categoryId: params.categoryId,
    syncStatus: params.syncStatus,
  }
  const [{ data, meta }, categories] = await Promise.all([
    listDataSources({
      page: Number(params.page) || 1,
      pageSize: Number(params.pageSize) || 10,
      search: params.search,
      sort: params.sort ? { field: params.sort.split(":")[0], direction: params.sort.split(":")[1] as "asc" | "desc" } : undefined,
      filters: filters.status || filters.categoryId || filters.syncStatus ? filters : undefined,
    }, organizationId),
    getCachedActiveDataSourceCategories(organizationId),
  ])

  return <DataSourceTable data={data} meta={meta} categories={categories} />
}
