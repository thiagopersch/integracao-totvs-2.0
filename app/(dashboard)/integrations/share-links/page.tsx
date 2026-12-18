import { Suspense } from "react"
import { getShareLinksPageData } from "@/actions/admin/share-links"
import { MigrationPendingNotice } from "@/components/shared/migration-pending-notice"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { ShareLinkTable } from "@/components/share-links/share-link-table"
import type { ShareLinkRow } from "@/components/share-links/shared"
import { isMissingTableError, logMigrationPending } from "@/lib/prisma-errors"

const FILTER_KEYS = ["clientId", "status"] as const

export default function ShareLinksPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <ShareLinksContent searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function ShareLinksContent({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const params = await searchParams
  const filters = Object.fromEntries(FILTER_KEYS.filter((key) => params[key]).map((key) => [key, params[key]]))
  let data: Awaited<ReturnType<typeof getShareLinksPageData>>
  try {
    data = await getShareLinksPageData({
      page: Number(params.page) || 1,
      pageSize: Number(params.pageSize) || 10,
      search: params.search,
      sort: params.sort ? { field: params.sort.split(":")[0], direction: params.sort.split(":")[1] as "asc" | "desc" } : undefined,
      filters,
    })
  } catch (error) {
    if (!isMissingTableError(error)) throw error
    logMigrationPending("Links compartilhados", error)
    return <MigrationPendingNotice feature="Os links compartilhados" />
  }

  const rows: ShareLinkRow[] = data.links.data.map((link) => ({
    ...link,
    expiresAt: link.expiresAt?.toISOString() ?? null,
    revokedAt: link.revokedAt?.toISOString() ?? null,
    lastAccessAt: link.lastAccessAt?.toISOString() ?? null,
    createdAt: link.createdAt.toISOString(),
  }))
  return <ShareLinkTable data={rows} meta={data.links.meta} clients={data.clients} tbcs={data.tbcs} branches={data.branches} showUsers={data.isAdmin} />
}
