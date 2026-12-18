import { Suspense } from "react"
import { cookies } from "next/headers"
import { listContracts } from "@/queries/contracts"
import { getDemandPeriodOptions } from "@/actions/demands"
import { listAllClients } from "@/actions/admin/clients"
import { listAllAnalysts } from "@/actions/analysts"
import { ContractTable } from "@/components/shared/contract-table"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { getRequestContext } from "@/lib/tenant"
import { PERIOD_COOKIE_NAME, resolvePeriod } from "@/lib/period"
import { formatMonthLabel, monthForPeriod } from "@/lib/contract-usage"
import { RegistrySyncBoundary } from "@/components/shared/registry-sync-boundary"

export default function ContractsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <ContractsContent searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function ContractsContent({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const params = await searchParams
  const { organizationId, allowedClientIds } = await getRequestContext()
  const cookieStore = await cookies()
  const period = resolvePeriod(params, cookieStore.get(PERIOD_COOKIE_NAME)?.value)
  // Consumption is shown for the selected month (current month for a year-only/no period), so a
  // contract created after the client's demands still shows the hours already logged that month.
  const usageMonth = monthForPeriod(period)
  const [{ data, meta }, clients, analysts, periodOptions] = await Promise.all([
    listContracts(
      {
        page: Number(params.page) || 1,
        pageSize: Number(params.pageSize) || 10,
        search: params.search,
        sort: params.sort ? { field: params.sort.split(":")[0], direction: params.sort.split(":")[1] as "asc" | "desc" } : undefined,
        filters: {
          ...(params.status ? { status: params.status } : {}),
          ...(params.type ? { type: params.type } : {}),
          ...(params.client ? { clientId: params.client } : {}),
        },
      },
      organizationId,
      allowedClientIds,
      usageMonth
    ),
    listAllClients(),
    listAllAnalysts(),
    getDemandPeriodOptions(),
  ])

  return (
    <>
    <ContractTable
      data={data}
      meta={meta}
      clients={clients}
      analysts={analysts}
      usageMonth={usageMonth}
      usageMonthLabel={formatMonthLabel(usageMonth)}
      period={period}
      years={periodOptions.years}
      monthsByYear={periodOptions.monthsByYear}
    />
    <RegistrySyncBoundary organizationId={organizationId} keys={["contracts"]} />
    </>
  )
}
