import { duplicateDemand } from "@/actions/demands"
import { registryScopeOf } from "@/lib/registry-scope"
import { demandService } from "@/services/demand.service"
import { requirePermission } from "@/lib/rbac"
import { serializeDemand } from "@/lib/mobile-demands"
import { mobileRoute, unwrapAction } from "@/lib/mobile-api"

/** "Duplicar" — copies the demand (same rules and side effects as the web). */
export const POST = mobileRoute<{ id: string }>(async (_request, { id }) => {
  const result = unwrapAction(await duplicateDemand(id))
  const ctx = await requirePermission("demands", "read")
  const copy = await demandService.getById((result.data as { id: string }).id, ctx.organizationId, ctx.allowedClientIds, registryScopeOf(ctx))
  return { demand: copy ? serializeDemand(copy) : null }
})
