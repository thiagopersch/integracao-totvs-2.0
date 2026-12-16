import { deleteDemand, updateDemand } from "@/actions/demands"
import { registryScopeOf } from "@/lib/registry-scope"
import { demandService } from "@/services/demand.service"
import { requirePermission } from "@/lib/rbac"
import { hasPermission } from "@/lib/permissions"
import { getDemandAnalystScope } from "@/lib/demand-scope"
import { demandFormFields, serializeDemand } from "@/lib/mobile-demands"
import { MobileApiError, mobileRoute, readJson, toFormData, unwrapAction } from "@/lib/mobile-api"

type Params = { id: string }

/** One demand, if it is in the user's client scope (and, for a scoped analyst, one of theirs). */
async function loadDemand(id: string) {
  const ctx = await requirePermission("demands", "read")
  const scope = await getDemandAnalystScope(ctx)
  const demand = await demandService.getById(id, ctx.organizationId, ctx.allowedClientIds, registryScopeOf(ctx))
  if (!demand || (scope && !demand.demandAnalysts.some(({ analyst }) => analyst.id === scope))) {
    throw new MobileApiError(404, "NOT_FOUND", "Demanda não encontrada ou fora do seu escopo de acesso.")
  }
  return { ctx, demand }
}

export const GET = mobileRoute<Params>(async (_request, { id }) => {
  const { ctx, demand } = await loadDemand(id)
  return {
    demand: serializeDemand(demand),
    can: {
      update: hasPermission(ctx.permissions, "demands", "update"),
      delete: hasPermission(ctx.permissions, "demands", "delete"),
      duplicate: hasPermission(ctx.permissions, "demands", "create"),
    },
  }
})

/** Edit — the web form's updateDemand; `seriesScope: "following"` edits this and the next occurrences. */
export const PATCH = mobileRoute<Params>(async (request, { id }) => {
  const body = await readJson(request)
  const result = unwrapAction(await updateDemand(id, toFormData(demandFormFields(body))))
  const { demand } = await loadDemand(id)
  return {
    demand: serializeDemand(demand),
    created: result.created ?? 0,
    replaced: result.replaced ?? 0,
    split: !!result.split,
  }
})

/** `?scope=following` also deletes the next occurrences of the demand's series. */
export const DELETE = mobileRoute<Params>(async (request, { id }) => {
  const scope = request.nextUrl.searchParams.get("scope") === "following" ? "following" : "this"
  await loadDemand(id)
  const result = unwrapAction(await deleteDemand(id, scope))
  return { deletedCount: result.deletedCount ?? 1 }
})
