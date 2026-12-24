import { getDemandAnalystScope } from "@/lib/demand-scope"
import { registryScopeOf } from "@/lib/registry-scope"
import type { requirePermission } from "@/lib/rbac"
import { demandHasAnalyst, demandService } from "@/services/demand.service"

/** The demand, when this user may see it (client, branch and analyst scope); throws otherwise. */
export async function assertDemandVisible(demandId: string, ctx: Awaited<ReturnType<typeof requirePermission>>) {
  const demand = await demandService.getById(demandId, ctx.organizationId, ctx.allowedClientIds, registryScopeOf(ctx))
  const analyst = await getDemandAnalystScope(ctx)
  if (!demand || (analyst && !(await demandHasAnalyst(demandId, analyst)))) {
    throw new Error("Demanda não encontrada ou fora do seu escopo de acesso")
  }
  return demand
}
