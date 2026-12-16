"use server"

import { activityLogService, type ActivityFilters } from "@/services/activity-log.service"
import { requirePermission } from "@/lib/rbac"
import type { RequestContext } from "@/lib/tenant"

const scopeOf = (ctx: RequestContext) => ({
  userId: ctx.userId,
  isAdmin: ctx.isAdmin,
  allowedClientIds: ctx.allowedClientIds,
})

export async function listActivityLog(
  page = 1,
  pageSize = 20,
  filters?: ActivityFilters,
  sort?: { field: "createdAt"; direction: "asc" | "desc" }
) {
  const ctx = await requirePermission("activity_logs", "read")
  // The scope always comes from the session: whatever `scope` the browser sent is overwritten.
  return activityLogService.list(ctx.organizationId, page, pageSize, { ...filters, scope: scopeOf(ctx) }, sort)
}

export async function listActivityTipoOptions() {
  const ctx = await requirePermission("activity_logs", "read")
  return activityLogService.listTipoOptions(ctx.organizationId, scopeOf(ctx))
}

export async function listActivityApiMethods() {
  const ctx = await requirePermission("activity_logs", "read")
  return activityLogService.listDistinctApiMethods(ctx.organizationId, scopeOf(ctx))
}

export async function listActivityStatusCodes() {
  const ctx = await requirePermission("activity_logs", "read")
  return activityLogService.listStatusCodes(ctx.organizationId, scopeOf(ctx))
}

export async function getActivitySoapResponse(id: string) {
  const ctx = await requirePermission("activity_logs", "read")
  return activityLogService.getSoapResponse(id, ctx.organizationId, scopeOf(ctx))
}
