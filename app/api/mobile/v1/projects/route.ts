import { listProjects } from "@/queries/projects"
import { requirePermission } from "@/lib/rbac"
import { serializeProjectSummary } from "@/lib/mobile-projects"
import { mobileRoute, pageFromQuery } from "@/lib/mobile-api"

const STATUSES = new Set(["PLANNING", "IN_PROGRESS", "ON_HOLD", "COMPLETED", "CANCELLED"])
const HEALTHS = new Set(["GREEN", "YELLOW", "RED"])

/** Gestão de Projetos list (portfolio order: most critical health first). `?mine=true` = mine only. */
export const GET = mobileRoute(async (request) => {
  const ctx = await requirePermission("projects", "read")
  const params = request.nextUrl.searchParams
  const { page, pageSize } = pageFromQuery(params)
  const status = params.get("status")
  const health = params.get("health")
  const { data, meta } = await listProjects(
    {
      page,
      pageSize,
      search: params.get("search")?.trim() || undefined,
      filters: {
        status: status && STATUSES.has(status) ? status : undefined,
        health: health && HEALTHS.has(health) ? health : undefined,
        mine: params.get("mine") === "true" ? "true" : undefined,
      },
    },
    { organizationId: ctx.organizationId, userId: ctx.userId, allowedClientIds: ctx.allowedClientIds },
    []
  )
  return { data: data.map(serializeProjectSummary), meta }
})
