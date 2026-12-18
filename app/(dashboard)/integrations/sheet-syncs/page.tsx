import { Suspense } from "react"
import { getSheetSyncsPageData } from "@/actions/demand-sheet-syncs"
import { getDemandPeriodOptions } from "@/actions/demands"
import { SheetSyncTable } from "@/components/sheet-syncs/sheet-sync-table"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { MigrationPendingNotice } from "@/components/shared/migration-pending-notice"
import { isMissingTableError, logMigrationPending } from "@/lib/prisma-errors"

const FILTER_KEYS = ["clientId", "schedule", "status", "lastRunStatus"] as const

export default function SheetSyncsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <SheetSyncsContent searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function SheetSyncsContent({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const params = await searchParams
  const filters = Object.fromEntries(FILTER_KEYS.filter((key) => params[key]).map((key) => [key, params[key]]))
  let data: Awaited<ReturnType<typeof getSheetSyncsPageData>>
  try {
    data = await getSheetSyncsPageData({
      page: Number(params.page) || 1,
      pageSize: Number(params.pageSize) || 10,
      search: params.search,
      sort: params.sort ? { field: params.sort.split(":")[0], direction: params.sort.split(":")[1] as "asc" | "desc" } : undefined,
      filters,
    })
  } catch (error) {
    if (!isMissingTableError(error)) throw error
    logMigrationPending("Planilhas Google", error)
    return <MigrationPendingNotice feature="As Planilhas Google" />
  }
  const { years } = await getDemandPeriodOptions()
  return (
    <SheetSyncTable
      data={data.syncs.data.map((s) => ({
        id: s.id,
        users: s.users,
        name: s.name,
        spreadsheetUrl: s.spreadsheetUrl,
        period: s.period,
        clientIds: s.clientIds,
        branchIds: s.branchIds,
        analystIds: s.analystIds,
        schedule: s.schedule,
        scheduleTime: s.scheduleTime,
        dayOfMonth: s.dayOfMonth,
        syncOnDemandChange: s.syncOnDemandChange,
        isActive: s.isActive,
        nextRunAt: s.nextRunAt?.toISOString() ?? null,
        pendingSyncAt: s.pendingSyncAt?.toISOString() ?? null,
        lastRunAt: s.lastRunAt?.toISOString() ?? null,
        lastRunStatus: s.lastRunStatus,
        lastRunMessage: s.lastRunMessage,
      }))}
      meta={data.syncs.meta}
      clients={data.clients}
      branches={data.branches}
      analysts={data.analysts}
      google={data.google}
      canManageGoogle={data.canManageGoogle}
      years={years}
      showUsers={data.isAdmin}
      extraClients={data.extraClients}
    />
  )
}
