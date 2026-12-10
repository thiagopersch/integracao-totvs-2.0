import { prisma } from "@/lib/prisma"
import type { Prisma } from "@/generated/prisma/client"
import type { TableLinkRow } from "@/lib/totvs-table-links"
import type { ListParams, PaginationMeta } from "@/types/common"

/** TOTVS RM table relationships (`totvs_table_links`, GLINKSREL) — global to every organization. */

const SORTABLE = new Set(["masterTable", "childTable", "masterField", "childField"])

export interface TableLinkFilters {
  search?: string
  masterTable?: string
  childTable?: string
}

type Where = Prisma.TotvsTableLinkWhereInput

function whereOf(f: TableLinkFilters): Where {
  const and: Where[] = []
  const search = f.search?.trim()
  if (search) {
    and.push({
      OR: [
        { masterTable: { contains: search, mode: "insensitive" } },
        { childTable: { contains: search, mode: "insensitive" } },
        { masterField: { contains: search, mode: "insensitive" } },
        { childField: { contains: search, mode: "insensitive" } },
      ],
    })
  }
  if (f.masterTable?.trim()) and.push({ masterTable: f.masterTable.trim().toUpperCase() })
  if (f.childTable?.trim()) and.push({ childTable: f.childTable.trim().toUpperCase() })
  return and.length ? { AND: and } : {}
}

const DEFAULT_ORDER: Prisma.TotvsTableLinkOrderByWithRelationInput[] = [
  { masterTable: "asc" },
  { childTable: "asc" },
  { masterField: "asc" },
  { childField: "asc" },
]

function orderOf(sort: ListParams["sort"]): Prisma.TotvsTableLinkOrderByWithRelationInput[] {
  if (sort && SORTABLE.has(sort.field)) {
    const primary = { [sort.field]: sort.direction } as Prisma.TotvsTableLinkOrderByWithRelationInput
    return [primary, ...DEFAULT_ORDER]
  }
  return DEFAULT_ORDER
}

const pkOf = (k: TableLinkRow) => ({ masterTable_childTable_masterField_childField: k })
const plain = ({ masterTable, childTable, masterField, childField }: TableLinkRow): TableLinkRow => ({
  masterTable,
  childTable,
  masterField,
  childField,
})
const sameKey = (a: TableLinkRow, b: TableLinkRow) =>
  a.masterTable === b.masterTable &&
  a.childTable === b.childTable &&
  a.masterField === b.masterField &&
  a.childField === b.childField
const describe = (r: TableLinkRow) => `${r.masterTable} → ${r.childTable} (${r.masterField} → ${r.childField})`

export const totvsTableLinksService = {
  filtersFrom(params: ListParams): TableLinkFilters {
    return {
      search: params.search,
      masterTable: typeof params.filters?.masterTable === "string" ? params.filters.masterTable : undefined,
      childTable: typeof params.filters?.childTable === "string" ? params.filters.childTable : undefined,
    }
  },

  async list(params: ListParams): Promise<{ data: TableLinkRow[]; meta: PaginationMeta }> {
    const page = Math.max(1, params.page ?? 1)
    const pageSize = Math.min(Math.max(1, params.pageSize ?? 25), 500)
    const where = whereOf(this.filtersFrom(params))
    const [rows, total] = await Promise.all([
      prisma.totvsTableLink.findMany({
        where,
        orderBy: orderOf(params.sort),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.totvsTableLink.count({ where }),
    ])
    return {
      data: rows.map(plain),
      meta: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    }
  },

  /** Distinct table names (master or child) for the filters and the form, with the dictionary's table description when known. */
  async searchTables(search: string, limit = 50): Promise<{ table: string; description: string | null }[]> {
    const q = search.trim().toUpperCase()
    const [masters, children] = await Promise.all([
      prisma.totvsTableLink.findMany({
        where: q ? { masterTable: { contains: q } } : {},
        distinct: ["masterTable"],
        select: { masterTable: true },
        orderBy: { masterTable: "asc" },
        take: limit,
      }),
      prisma.totvsTableLink.findMany({
        where: q ? { childTable: { contains: q } } : {},
        distinct: ["childTable"],
        select: { childTable: true },
        orderBy: { childTable: "asc" },
        take: limit,
      }),
    ])
    const names = [...new Set([...masters.map((r) => r.masterTable), ...children.map((r) => r.childTable)])]
      .sort()
      .slice(0, limit)
    const described = names.length
      ? await prisma.totvsDictionaryColumn.findMany({
          where: { table: { in: names }, column: "#" },
          select: { table: true, description: true },
        })
      : []
    const byTable = new Map(described.map((d) => [d.table, d.description]))
    return names.map((table) => ({ table, description: byTable.get(table) ?? null }))
  },

  /** Every row matching the filters, in pages — for the export. */
  async *iterate(filters: TableLinkFilters, chunk = 5000): AsyncGenerator<TableLinkRow[]> {
    const where = whereOf(filters)
    let cursor: TableLinkRow | undefined
    for (;;) {
      const rows = await prisma.totvsTableLink.findMany({
        where,
        orderBy: DEFAULT_ORDER,
        take: chunk,
        ...(cursor ? { skip: 1, cursor: pkOf(cursor) } : {}),
      })
      if (rows.length === 0) return
      yield rows.map(plain)
      if (rows.length < chunk) return
      cursor = plain(rows[rows.length - 1])
    }
  },

  /** Every link whose two tables are both in `tables` — what a SQL builder needs to join them. */
  async linksAmong(tables: string[]): Promise<TableLinkRow[]> {
    const names = [...new Set(tables.map((t) => t.trim().toUpperCase()).filter(Boolean))]
    if (names.length < 2) return []
    const rows = await prisma.totvsTableLink.findMany({
      where: { masterTable: { in: names }, childTable: { in: names } },
      orderBy: DEFAULT_ORDER,
    })
    return rows.map(plain)
  },

  /** Every link with at least one end in `tables` — to find the tables related to them. */
  async linksTouching(tables: string[]): Promise<TableLinkRow[]> {
    const names = [...new Set(tables.map((t) => t.trim().toUpperCase()).filter(Boolean))]
    if (!names.length) return []
    const rows = await prisma.totvsTableLink.findMany({
      where: { OR: [{ masterTable: { in: names } }, { childTable: { in: names } }] },
      orderBy: DEFAULT_ORDER,
    })
    return rows.map(plain)
  },

  async count(): Promise<number> {
    return prisma.totvsTableLink.count()
  },

  async create(row: TableLinkRow): Promise<TableLinkRow> {
    const exists = await prisma.totvsTableLink.findUnique({ where: pkOf(row) })
    if (exists) throw new Error(`Já existe o vínculo ${describe(row)}`)
    await prisma.totvsTableLink.create({ data: row })
    return row
  },

  /** The key is the whole row, so an edit moves it to the new key (refused when that key exists). */
  async update(key: TableLinkRow, row: TableLinkRow): Promise<{ before: TableLinkRow; after: TableLinkRow }> {
    const before = await prisma.totvsTableLink.findUnique({ where: pkOf(key) })
    if (!before) throw new Error("Vínculo não encontrado")
    if (!sameKey(key, row)) {
      const clash = await prisma.totvsTableLink.findUnique({ where: pkOf(row) })
      if (clash) throw new Error(`Já existe o vínculo ${describe(row)}`)
    }
    await prisma.totvsTableLink.update({ where: pkOf(key), data: row })
    return { before: plain(before), after: row }
  },

  /** Nothing references the links, so there is no blocking check — every key found is removed. */
  async remove(keys: TableLinkRow[]): Promise<number> {
    if (keys.length === 0) return 0
    const result = await prisma.totvsTableLink.deleteMany({ where: { OR: keys.map(plain) } })
    return result.count
  },

  /** Upserts one batch (inserts new rows, refreshes `updated_at` of existing ones). Duplicated keys in the batch keep the last. */
  async upsertBatch(rows: TableLinkRow[]): Promise<{ inserted: number; updated: number }> {
    const unique = [
      ...new Map(rows.map((r) => [`${r.masterTable}|${r.childTable}|${r.masterField}|${r.childField}`, r])).values(),
    ]
    if (unique.length === 0) return { inserted: 0, updated: 0 }
    // unnest keeps it at 4 parameters whatever the batch size; xmax = 0 only on freshly inserted tuples.
    const result = await prisma.$queryRaw<{ inserted: number; updated: number }[]>`
      WITH up AS (
        INSERT INTO "totvs_table_links" ("master_table","child_table","master_field","child_field","updated_at")
        SELECT mt, ct, mf, cf, now() FROM unnest(
          ${unique.map((r) => r.masterTable)}::text[], ${unique.map((r) => r.childTable)}::text[],
          ${unique.map((r) => r.masterField)}::text[], ${unique.map((r) => r.childField)}::text[]
        ) AS x(mt, ct, mf, cf)
        ON CONFLICT ("master_table","child_table","master_field","child_field") DO UPDATE SET "updated_at" = now()
        RETURNING (xmax = 0) AS inserted
      )
      SELECT count(*) FILTER (WHERE inserted)::int AS inserted, count(*) FILTER (WHERE NOT inserted)::int AS updated FROM up`
    return result[0] ?? { inserted: 0, updated: 0 }
  },

  /** "replace" finish: removes every row the import did not write (written before `startedAt`). */
  async finalizeReplace(startedAt: Date): Promise<number> {
    return (await prisma.totvsTableLink.deleteMany({ where: { updatedAt: { lt: startedAt } } })).count
  },

  /** Database clock — the reference for `finalizeReplace`, so app/DB clock skew cannot delete fresh rows. */
  async now(): Promise<Date> {
    const [{ now }] = await prisma.$queryRaw<{ now: Date }[]>`SELECT now() AS now`
    return now
  },
}
