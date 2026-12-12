import { getProjectById } from "@/queries/projects"
import { requirePermission } from "@/lib/rbac"
import { serializeProjectDetail } from "@/lib/mobile-projects"
import { MobileApiError, mobileRoute } from "@/lib/mobile-api"

/** Project detail (read-only on mobile; planning/board stay on the web). */
export const GET = mobileRoute<{ id: string }>(async (_request, { id }) => {
  const ctx = await requirePermission("projects", "read")
  const project = await getProjectById(id, ctx.organizationId, ctx.allowedClientIds)
  if (!project) throw new MobileApiError(404, "NOT_FOUND", "Projeto não encontrado ou fora do seu escopo de acesso.")
  return { project: serializeProjectDetail(project) }
})
