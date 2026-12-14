import { getDemandFilterOptions, getDemandFormData, getDemandPeriodOptions } from "@/actions/demands"
import { requirePermission } from "@/lib/rbac"
import { hasPermission } from "@/lib/permissions"
import { mobileRoute, periodFromQuery } from "@/lib/mobile-api"

type Named = { id: string; name: string; color: string }
const named = <T extends Named & { status?: boolean }>(rows: T[]) =>
  rows.map((r) => ({ id: r.id, name: r.name, color: r.color, active: r.status !== false }))

/**
 * What the demand screens need beyond the list: filter values present in the period, the periods
 * that have demands and — for who can create — the form catalogs (with the Cliente → Setores →
 * Solicitantes links, lib/demand-cascade.ts), linkable projects and the user's own analyst.
 */
export const GET = mobileRoute(async (request) => {
  const ctx = await requirePermission("demands", "read")
  const period = periodFromQuery(request.nextUrl.searchParams)
  const canCreate = hasPermission(ctx.permissions, "demands", "create")

  const [filterOptions, periodOptions, form] = await Promise.all([
    getDemandFilterOptions(period),
    getDemandPeriodOptions(),
    canCreate ? getDemandFormData() : Promise.resolve(null),
  ])

  return {
    periodOptions,
    filters: {
      clients: named(filterOptions.clients),
      analysts: filterOptions.analysts,
      branches: filterOptions.branches,
      projects: filterOptions.projects,
      demandTypes: filterOptions.demandTypes,
      tags: filterOptions.tags,
      statuses: filterOptions.statuses,
      priorities: filterOptions.priorities,
      requesters: filterOptions.requesters,
      departments: filterOptions.departments,
      maxDurationMinutes: filterOptions.maxDurationMinutes,
    },
    form: form
      ? {
          // userId picks the assignee's analyst when hours are logged from a project task.
          analysts: form.catalogs.analysts.map((a) => ({ ...named([a])[0], userId: a.userId })),
          clients: named(form.catalogs.clients),
          branches: form.catalogs.branches.map((b) => ({ ...named([b])[0], clientId: b.clientId })),
          requesters: form.catalogs.requesters.map((r) => ({
            id: r.id,
            name: r.name,
            color: r.color,
            active: r.status !== false,
            clientIds: r.clientIds,
            branches: r.branches,
          })),
          departments: form.catalogs.departments.map((d) => ({
            id: d.id,
            name: d.name,
            color: d.color,
            clientIds: d.clientIds,
            requesterIds: d.requesterIds,
            branches: d.branches,
          })),
          demandTypes: named(form.catalogs.demandTypes),
          tags: named(form.catalogs.tags),
          projects: form.context.projects,
          myAnalystId: form.context.myAnalystId,
        }
      : null,
    can: {
      create: canCreate,
      update: hasPermission(ctx.permissions, "demands", "update"),
      delete: hasPermission(ctx.permissions, "demands", "delete"),
      // The web's "Exportar" (reports:read) and "Importar" (demands:create) of the demands toolbar.
      export: hasPermission(ctx.permissions, "reports", "read"),
      import: canCreate,
    },
  }
})
