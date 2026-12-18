import { Suspense } from "react"
import { getRubeusCredentials } from "@/actions/admin/rubeus-credentials"
import { MigrationPendingNotice } from "@/components/shared/migration-pending-notice"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { RubeusAccountTable } from "@/components/rubeus-accounts/rubeus-account-table"
import type { RubeusAccountRow } from "@/components/rubeus-accounts/shared"
import { getRequestContext } from "@/lib/tenant"
import { isMissingTableError, logMigrationPending } from "@/lib/prisma-errors"

const FILTER_KEYS = ["status"] as const

export default function RubeusAccountsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <RubeusAccountsContent searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function RubeusAccountsContent({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const params = await searchParams
  const filters = Object.fromEntries(FILTER_KEYS.filter((key) => params[key]).map((key) => [key, params[key]]))
  let result: Awaited<ReturnType<typeof getRubeusCredentials>>
  try {
    result = await getRubeusCredentials({
      page: Number(params.page) || 1,
      pageSize: Number(params.pageSize) || 10,
      search: params.search,
      sort: params.sort ? { field: params.sort.split(":")[0], direction: params.sort.split(":")[1] as "asc" | "desc" } : undefined,
      filters,
    })
  } catch (error) {
    if (!isMissingTableError(error)) throw error
    logMigrationPending("Contas Rubeus", error)
    return <MigrationPendingNotice feature="As contas Rubeus" />
  }

  const rows: RubeusAccountRow[] = result.data.map((account) => ({
    id: account.id,
    users: account.users,
    name: account.name,
    email: account.email,
    isActive: account.isActive,
    hasPassword: true,
    lastCheckedAt: account.lastCheckedAt?.toISOString() ?? null,
    lastError: account.lastError,
    createdAt: account.createdAt.toISOString(),
  }))
  const ctx = await getRequestContext()
  return <RubeusAccountTable data={rows} meta={result.meta} showUsers={ctx.role === "ADMIN"} />
}
