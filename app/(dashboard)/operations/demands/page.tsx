import { Suspense } from "react"
import { cookies } from "next/headers"
import { getDemandPeriodOptions, getDemandFilterOptions, getDemandFormContext } from "@/actions/demands"
import { listDemands } from "@/queries/demands"
import { listAllAnalysts } from "@/actions/analysts"
import { listAllClients } from "@/actions/admin/clients"
import { listAllRequesters } from "@/actions/requesters"
import { listAllDepartments } from "@/actions/departments"
import { listAllBranches } from "@/actions/branches"
import { getCachedRegistryFingerprint } from "@/queries/registries"
import { registryScopeOf } from "@/lib/registry-scope"
import { listAllDemandTypes } from "@/actions/demand-types"
import { listAllTags } from "@/actions/tags"
import { DemandTable } from "@/components/shared/demand-table"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { getRequestContext } from "@/lib/tenant"
import { hasPermission } from "@/lib/permissions"
import { getDemandAnalystScope } from "@/lib/demand-scope"
import { PERIOD_COOKIE_NAME, resolvePeriod } from "@/lib/period"

const FILTER_PARAMS = [
  "clientId",
  "branchId",
  "projectId",
  "analystId",
  "requesterId",
  "departmentId",
  "demandTypeId",
  "tagId",
  "priority",
  "status",
  "dateFrom",
  "dateTo",
  "minDuration",
] as const

// Demand import can process 100+ rows in batched transactions (see import.service.ts bulkCreate)
// — raise the Server Action timeout for this page beyond the platform default so large imports
// have time to finish.
export const maxDuration = 60

export default function DemandsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <DemandsContent searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function DemandsContent({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const [params, ctx, cookieStore] = await Promise.all([searchParams, getRequestContext(), cookies()])
  const analystScope = await getDemandAnalystScope(ctx)
  const period = resolvePeriod(params, cookieStore.get(PERIOD_COOKIE_NAME)?.value)

  const filters = Object.fromEntries(FILTER_PARAMS.filter((key) => params[key]).map((key) => [key, params[key]]))

  const canCreate = hasPermission(ctx.permissions, "demands", "create")
  const [{ data, meta, totalsByClient }, analysts, clients, filterOptions, requesters, departments, demandTypes, tags, periodOptions, formContext, branches, registrySignature] = await Promise.all([
    listDemands({
      page: Number(params.page) || 1,
      pageSize: Number(params.pageSize) || 10,
      search: params.search,
      sort: params.sort ? { field: params.sort.split(":")[0], direction: params.sort.split(":")[1] as "asc" | "desc" } : undefined,
      filters: Object.keys(filters).length ? filters : undefined,
    }, ctx.organizationId, ctx.allowedClientIds, analystScope, period, registryScopeOf(ctx)),
    listAllAnalysts(),
    listAllClients(),
    getDemandFilterOptions(period),
    listAllRequesters(),
    listAllDepartments(),
    listAllDemandTypes(),
    listAllTags(),
    getDemandPeriodOptions(),
    canCreate ? getDemandFormContext() : Promise.resolve({ projects: [], myAnalystId: null }),
    listAllBranches(),
    getCachedRegistryFingerprint(ctx.organizationId),
  ])

  return (
    <DemandTable
      data={data}
      meta={meta}
      analysts={analysts}
      clients={clients}
      branches={branches}
      filterOptions={filterOptions}
      requesters={requesters}
      departments={departments}
      demandTypes={demandTypes}
      tags={tags}
      totalsByClient={totalsByClient}
      period={period}
      years={periodOptions.years}
      monthsByYear={periodOptions.monthsByYear}
      formContext={formContext}
      registrySignature={registrySignature}
    />
  )
}
