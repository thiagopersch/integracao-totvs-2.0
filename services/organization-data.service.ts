import "server-only"
import { prisma } from "@/lib/prisma"
import { ENTITY_LABELS } from "@/lib/entity-labels"
import { displayValue } from "@/lib/organization-data/redact"
import { BY_PARENT_ID, organizationScopes, schemaModel } from "@/lib/organization-data/scope"
import { SCHEMA_MODELS } from "@/generated/prisma-models"
import type { ListParams } from "@/types/common"

/** Read-only view of everything an organization holds. Only reachable by the general administrator. */

type Delegate = {
  count(args: object): Promise<number>
  findMany(args: object): Promise<Record<string, unknown>[]>
}

const delegate = (name: string) => (prisma as unknown as Record<string, Delegate>)[schemaModel(name)!.delegate]

const label = (name: string) => ENTITY_LABELS[name] ?? name

async function scopeOf(organizationId: string, name: string) {
  const scopes = organizationScopes(organizationId)
  const byId = BY_PARENT_ID[name]
  if (!byId) return scopes.get(name)
  const parents = await delegate(byId.parent).findMany({ where: scopes.get(byId.parent)!, select: { id: true } })
  return { [byId.field]: { in: parents.map((p) => p.id) } }
}

const toRow = (model: string, record: Record<string, unknown>, index: number) => ({
  id: String(record.id ?? index),
  values: Object.fromEntries(schemaModel(model)!.fields.map((f) => [f.name, displayValue(model, f.name, f.type, record[f.name])])),
})

export type OrganizationRow = ReturnType<typeof toRow>

export const organizationDataService = {
  async list(params: ListParams) {
    const page = params.page || 1
    const pageSize = params.pageSize || 10
    const where = params.search
      ? { OR: ["name", "slug", "document"].map((field) => ({ [field]: { contains: params.search, mode: "insensitive" as const } })) }
      : {}
    const sortable = ["name", "slug", "plan", "status", "createdAt"]
    const orderBy = params.sort && sortable.includes(params.sort.field) ? { [params.sort.field]: params.sort.direction === "desc" ? "desc" : "asc" } : { name: "asc" as const }
    const [rows, total] = await Promise.all([
      prisma.organization.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { _count: { select: { memberships: true, clients: true, demands: true, projects: true } } },
      }),
      prisma.organization.count({ where }),
    ])
    const data = rows.map((o) => ({
      id: o.id,
      name: o.name,
      slug: o.slug,
      document: o.document,
      plan: o.plan,
      status: o.status,
      deleted: Boolean(o.deletedAt),
      createdAt: o.createdAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }),
      users: o._count.memberships,
      clients: o._count.clients,
      demands: o._count.demands,
      projects: o._count.projects,
    }))
    return { data, meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } }
  },

  /** The organization itself and how many records each table holds for it. */
  async overview(organizationId: string) {
    const organization = await prisma.organization.findUnique({ where: { id: organizationId } })
    if (!organization) return null

    const names = SCHEMA_MODELS.map((m) => m.name).filter((n) => n !== "Organization")
    const tables: { model: string; label: string; count: number }[] = []
    // In batches, so ~130 counts don't take every database connection at once.
    for (let i = 0; i < names.length; i += 8) {
      const batch = names.slice(i, i + 8).map(async (model) => {
        const where = await scopeOf(organizationId, model)
        return where ? { model, label: label(model), count: await delegate(model).count({ where }) } : null
      })
      tables.push(...(await Promise.all(batch)).filter((t) => t !== null))
    }
    tables.sort((a, b) => a.label.localeCompare(b.label, "pt-BR"))

    return {
      name: organization.name,
      fields: toRow("Organization", organization, 0).values,
      tables,
    }
  },

  async records(organizationId: string, model: string, params: ListParams) {
    const meta = schemaModel(model)
    const where = meta && model !== "Organization" ? await scopeOf(organizationId, model) : undefined
    if (!meta || !where) return null

    const page = params.page || 1
    const pageSize = params.pageSize || 10
    const columns = meta.fields.filter((f) => f.type !== "Bytes")
    const sortable = columns.filter((f) => !f.list && f.type !== "Json").map((f) => f.name)
    const texts = columns.filter((f) => f.type === "String" && !f.list).map((f) => f.name)
    const filter =
      params.search && texts.length
        ? { AND: [where, { OR: texts.map((f) => ({ [f]: { contains: params.search, mode: "insensitive" } })) }] }
        : where
    const field = params.sort && sortable.includes(params.sort.field) ? params.sort.field : ["createdAt", "id"].find((f) => sortable.includes(f))
    const orderBy = field ? { [field]: params.sort?.direction === "asc" ? "asc" : "desc" } : undefined

    const [records, total] = await Promise.all([
      delegate(model).findMany({
        where: filter,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        // Binary columns are never read.
        select: Object.fromEntries(columns.map((f) => [f.name, true])),
      }),
      delegate(model).count({ where: filter }),
    ])
    return {
      label: label(model),
      columns: columns.map((f) => f.name),
      sortable,
      rows: records.map((r, i) => toRow(model, r, i)),
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    }
  },
}
