import { createDemand } from "@/actions/demands"
import { registryScopeOf } from "@/lib/registry-scope"
import { listDemands } from "@/queries/demands"
import { demandService } from "@/services/demand.service"
import { requirePermission } from "@/lib/rbac"
import { getDemandAnalystScope } from "@/lib/demand-scope"
import { demandFormFields, serializeDemand } from "@/lib/mobile-demands"
import { mobileRoute, pageFromQuery, periodFromQuery, readJson, toFormData, unwrapAction } from "@/lib/mobile-api"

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
const SORT_FIELDS = new Set(["date", "name", "durationMinutes", "status", "priority", "createdAt"])

/**
 * Demands list, same rules as /operations/demands: client scope, analyst scope (an analyst without
 * "see all" only gets theirs), `?year=&month=` period, filters (comma-separated ids), `search`,
 * `sort=field:asc|desc`. Also returns the hours by client of the whole filtered set.
 */
export const GET = mobileRoute(async (request) => {
  const ctx = await requirePermission("demands", "read")
  const params = request.nextUrl.searchParams
  const analystScope = await getDemandAnalystScope(ctx)
  const period = periodFromQuery(params)
  const { page, pageSize } = pageFromQuery(params)

  const filters = Object.fromEntries(FILTER_PARAMS.flatMap((key) => (params.get(key) ? [[key, params.get(key)!]] : [])))
  const [field, direction] = (params.get("sort") ?? "").split(":")
  const sort = SORT_FIELDS.has(field)
    ? { field, direction: direction === "asc" ? ("asc" as const) : ("desc" as const) }
    : undefined
  const search = params.get("search")?.trim() || undefined

  const { data, meta, totalsByClient } = await listDemands(
    { page, pageSize, search, sort, filters: Object.keys(filters).length ? filters : undefined },
    ctx.organizationId,
    ctx.allowedClientIds,
    analystScope,
    period,
    registryScopeOf(ctx)
  )
  const totalHours = Math.round(totalsByClient.reduce((sum, c) => sum + c.hours, 0) * 100) / 100
  return { data: data.map(serializeDemand), meta, totalsByClient, totalHours }
})

/** New demand — the web form's createDemand (409 NEEDS_CONFIRMATION when a repeat passes the contract). */
export const POST = mobileRoute(async (request) => {
  const body = await readJson(request)
  const result = unwrapAction(await createDemand(toFormData(demandFormFields(body))))
  const ctx = await requirePermission("demands", "read")
  const saved = result.data as { id: string }
  const demand = await demandService.getById(saved.id, ctx.organizationId, ctx.allowedClientIds, registryScopeOf(ctx))
  return { demand: demand ? serializeDemand(demand) : null, created: result.created ?? 1, split: !!result.split }
})
