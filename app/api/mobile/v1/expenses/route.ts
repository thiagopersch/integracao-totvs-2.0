import { createExpense } from "@/actions/expenses"
import { listExpenses } from "@/queries/expenses"
import { requirePermission } from "@/lib/rbac"
import { hasPermission } from "@/lib/permissions"
import { serializeExpense } from "@/lib/mobile-expenses"
import { mobileRoute, pageFromQuery, readJson, toFormData, unwrapAction } from "@/lib/mobile-api"

const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/

/** Expenses (general + of the user's clients). `?period=YYYY-MM`, `?search=`, `?sort=field:asc|desc`. */
export const GET = mobileRoute(async (request) => {
  const ctx = await requirePermission("expenses", "read")
  const params = request.nextUrl.searchParams
  const { page, pageSize } = pageFromQuery(params)
  const period = params.get("period")
  // The columns the web table sorts by; anything else keeps the default (month, newest first).
  const sort = params.get("sort")?.match(/^(period|category|description|amount):(asc|desc)$/)
  const { data, meta } = await listExpenses(
    {
      page,
      pageSize,
      search: params.get("search")?.trim() || undefined,
      filters: period && PERIOD.test(period) ? { period } : undefined,
      sort: sort ? { field: sort[1], direction: sort[2] as "asc" | "desc" } : undefined,
    },
    ctx.organizationId,
    ctx.allowedClientIds
  )
  return {
    data: data.map(serializeExpense),
    meta,
    can: {
      create: hasPermission(ctx.permissions, "expenses", "create"),
      update: hasPermission(ctx.permissions, "expenses", "update"),
      delete: hasPermission(ctx.permissions, "expenses", "delete"),
    },
  }
})

export const POST = mobileRoute(async (request) => {
  const body = await readJson(request)
  const result = unwrapAction(
    await createExpense(
      toFormData({
        category: typeof body.category === "string" ? body.category : "",
        description: typeof body.description === "string" ? body.description : "",
        amount: typeof body.amount === "number" ? body.amount : undefined,
        period: typeof body.period === "string" ? body.period : "",
        clientId: typeof body.clientId === "string" ? body.clientId : null,
        projectId: typeof body.projectId === "string" ? body.projectId : null,
      })
    )
  )
  return { id: (result.data as { id: string }).id }
})
