import { prisma } from "@/lib/prisma"
import { hasPermission } from "@/lib/permissions"
import { branchIdScopeWhere } from "@/lib/client-access"
import { getDemandAnalystScope } from "@/lib/demand-scope"
import { projectScopeWhere } from "@/services/project.service"
import type { RequestContext } from "@/lib/tenant"

export type SearchHit = { group: string; id: string; label: string; detail?: string; href: string }

const LIMIT = 5

/** Ctrl/Cmd+K: each group only for who can read it, with the same scope as its list page. */
export async function globalSearch(term: string, ctx: RequestContext): Promise<SearchHit[]> {
  const { organizationId, allowedClientIds, permissions } = ctx
  const can = (resource: string) => hasPermission(permissions, resource, "read")
  const contains = { contains: term, mode: "insensitive" as const }
  const listHref = (path: string, name: string) => `${path}?search=${encodeURIComponent(name)}`

  const groups = await Promise.all([
    can("clients")
      ? prisma.client
          .findMany({
            where: { organizationId, deletedAt: null, id: { in: allowedClientIds }, name: contains },
            select: { id: true, name: true },
            orderBy: { name: "asc" },
            take: LIMIT,
          })
          .then((rows) => rows.map((r) => ({ group: "Clientes", id: r.id, label: r.name, href: listHref("/registry/clients", r.name) })))
      : [],
    can("demands")
      ? getDemandAnalystScope(ctx).then((analystId) =>
          prisma.demand
            .findMany({
              where: {
                organizationId,
                deletedAt: null,
                clientId: { in: allowedClientIds },
                name: contains,
                ...(analystId ? { demandAnalysts: { some: { analystId } } } : {}),
                AND: [branchIdScopeWhere(ctx)],
              },
              select: { id: true, name: true, client: { select: { name: true } } },
              orderBy: { date: "desc" },
              take: LIMIT,
            })
            .then((rows) =>
              rows.map((r) => ({ group: "Demandas", id: r.id, label: r.name, detail: r.client.name, href: listHref("/operations/demands", r.name) }))
            )
        )
      : [],
    can("projects")
      ? prisma.project
          .findMany({
            where: {
              organizationId,
              deletedAt: null,
              AND: [projectScopeWhere(allowedClientIds), { OR: [{ name: contains }, { code: contains }] }],
            },
            select: { id: true, name: true, code: true },
            orderBy: { updatedAt: "desc" },
            take: LIMIT,
          })
          .then((rows) => rows.map((r) => ({ group: "Projetos", id: r.id, label: r.name, detail: r.code, href: `/operations/projects/${r.id}` })))
      : [],
    can("sentences")
      ? prisma.sentence
          .findMany({
            where: { organizationId, deletedAt: null, OR: [{ name: contains }, { code: contains }] },
            select: { id: true, name: true, code: true },
            orderBy: { name: "asc" },
            take: LIMIT,
          })
          .then((rows) => rows.map((r) => ({ group: "Sentenças", id: r.id, label: r.name, detail: r.code, href: listHref("/totvs/sentences", r.code) })))
      : [],
    can("data_sources")
      ? prisma.dataSource
          .findMany({
            where: { organizationId, deletedAt: null, title: contains },
            select: { id: true, title: true },
            orderBy: { title: "asc" },
            take: LIMIT,
          })
          .then((rows) => rows.map((r) => ({ group: "Fontes de dados", id: r.id, label: r.title, href: listHref("/totvs/data-sources", r.title) })))
      : [],
  ])
  return groups.flat()
}
