import { Suspense } from "react"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { TotvsTableLinksTable } from "@/components/shared/totvs-table-links-table"
import { requirePermission } from "@/lib/rbac"
import { listTotvsTableLinks } from "@/queries/totvs-table-links"

export default function TotvsTableLinksPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <TotvsTableLinksContent searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function TotvsTableLinksContent({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requirePermission("totvs_table_links", "read")
  const params = await searchParams
  const filters = {
    search: params.search || undefined,
    masterTable: params.masterTable || undefined,
    childTable: params.childTable || undefined,
  }
  const { data, meta } = await listTotvsTableLinks({
    page: Number(params.page) || 1,
    pageSize: Number(params.pageSize) || 25,
    search: filters.search,
    sort: params.sort
      ? { field: params.sort.split(":")[0], direction: params.sort.split(":")[1] as "asc" | "desc" }
      : undefined,
    filters: { masterTable: filters.masterTable, childTable: filters.childTable },
  })

  return <TotvsTableLinksTable data={data} meta={meta} filters={filters} />
}
