import { Suspense } from "react"
import { listCrmSearchHistory } from "@/actions/rubeus-crm"
import { CrmHistoryTable, type HistoryRow } from "@/components/rubeus-crm/crm-history-table"
import { MigrationPendingNotice } from "@/components/shared/migration-pending-notice"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { prisma } from "@/lib/prisma"
import { isMissingTableError, logMigrationPending } from "@/lib/prisma-errors"
import { getRequestContext } from "@/lib/tenant"

const FILTER_KEYS = ["clientId", "mode", "status"] as const

export default function CrmHistoryPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <CrmHistoryContent searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

/** Criteria as stored (already masked) in one readable line. */
function describe(criteria: unknown): string {
  const c = (criteria ?? {}) as Record<string, unknown>
  if (typeof c.field === "string") return `${c.field}: ${String(c.term ?? "")}`
  if (typeof c.contactId === "string") return `contato ${c.contactId}`
  if (typeof c.request === "string") return String(c.request)
  return JSON.stringify(c).slice(0, 120)
}

async function CrmHistoryContent({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const params = await searchParams
  const filters = Object.fromEntries(FILTER_KEYS.filter((key) => params[key]).map((key) => [key, params[key]]))
  let result: Awaited<ReturnType<typeof listCrmSearchHistory>>
  let clients: { id: string; name: string; color: string }[]
  try {
    const ctx = await getRequestContext()
    result = await listCrmSearchHistory({
      page: Number(params.page) || 1,
      pageSize: Number(params.pageSize) || 10,
      search: params.search,
      sort: params.sort ? { field: params.sort.split(":")[0], direction: params.sort.split(":")[1] as "asc" | "desc" } : undefined,
      filters,
    })
    clients = await prisma.client.findMany({ where: { id: { in: ctx.allowedClientIds }, organizationId: ctx.organizationId }, orderBy: { name: "asc" }, select: { id: true, name: true, color: true } })
  } catch (error) {
    if (!isMissingTableError(error)) throw error
    logMigrationPending("Histórico CRM Rubeus", error)
    return <MigrationPendingNotice feature="O histórico de consultas ao CRM" />
  }
  const rows: HistoryRow[] = result.data.map((r) => ({
    id: r.id,
    userName: r.userName,
    mode: r.mode,
    criteria: describe(r.criteria),
    resultCount: r.resultCount,
    success: r.success,
    errorKind: r.errorKind,
    durationMs: r.durationMs,
    createdAt: r.createdAt.toISOString(),
    clientId: r.client.id,
    clientName: r.client.name,
    linkCrm: r.channel?.crm?.link ?? r.client.linkCrm,
  }))
  return <CrmHistoryTable data={rows} meta={result.meta} clients={clients} />
}
