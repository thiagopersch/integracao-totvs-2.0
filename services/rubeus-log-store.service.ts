import type { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"
import { canonicalRow, parseRubeusDate, type StoredLog, type StoredLogFilter, type StoredLogStatus } from "@/lib/rubeus-logs/stored"
import type { RubeusLogDetail, RubeusLogRow } from "@/lib/rubeus-logs/types"

const CHUNK = 1000

function columns(row: RubeusLogRow) {
  return {
    portalId: row.portal_id,
    portalTitle: row.portal_title,
    selectiveProcessId: row.selective_process_id,
    categoriesId: row.categories_id,
    categoriesTitle: row.categories_title,
    logTypeId: row.log_type_id,
    duration: row.duration == null ? null : Math.round(row.duration),
    description: row.description,
    personName: row.person_name,
    createdAtRubeus: parseRubeusDate(row.created_at),
    row: row as unknown as Prisma.InputJsonValue,
  }
}

function where(organizationId: string, clientId: string, f: StoredLogFilter): Prisma.RubeusLogWhereInput {
  const and: Prisma.RubeusLogWhereInput[] = []
  if (f.categoriesIds?.length) and.push({ categoriesId: { in: f.categoriesIds } })
  // log_type_id 1 = erro; anything else (0/null) = info — see isErrorLog.
  if (f.type === "error") and.push({ logTypeId: 1 })
  if (f.type === "info") and.push({ OR: [{ logTypeId: { not: 1 } }, { logTypeId: null }] })
  if (f.text?.trim()) {
    const contains = f.text.trim()
    and.push({
      OR: [
        { description: { contains, mode: "insensitive" } },
        { categoriesTitle: { contains, mode: "insensitive" } },
        { personName: { contains, mode: "insensitive" } },
      ],
    })
  }
  if (f.minDurationMs != null && f.minDurationMs > 0) and.push({ duration: { gte: f.minDurationMs } })
  if (f.maxDurationMs != null && f.maxDurationMs > 0) and.push({ duration: { lte: f.maxDurationMs } })
  if (f.portalIds?.length) and.push({ portalId: { in: f.portalIds } })
  if (f.selectiveProcessIds?.length) and.push({ selectiveProcessId: { in: f.selectiveProcessIds } })
  if (f.from) and.push({ createdAtRubeus: { gte: new Date(`${f.from}T00:00:00`) } })
  if (f.to) and.push({ createdAtRubeus: { lte: new Date(`${f.to}T23:59:59.999`) } })
  return { organizationId, clientId, AND: and }
}

export const rubeusLogStoreService = {
  /**
   * Stores the logs the client doesn't have yet and reports, per Rubeus log id, whether it was new,
   * identical to the stored one or different (the stored row is kept — syncing is explicit).
   */
  async storeNew(organizationId: string, clientId: string, rows: RubeusLogRow[]): Promise<Record<number, StoredLogStatus>> {
    const status: Record<number, StoredLogStatus> = {}
    const unique = [...new Map(rows.map((r) => [r.id, r])).values()]
    for (let i = 0; i < unique.length; i += CHUNK) {
      const chunk = unique.slice(i, i + CHUNK)
      const existing = await prisma.rubeusLog.findMany({
        where: { clientId, organizationId, rubeusLogId: { in: chunk.map((r) => r.id) } },
        select: { rubeusLogId: true, row: true },
      })
      const byId = new Map(existing.map((e) => [e.rubeusLogId, e.row as unknown as RubeusLogRow]))
      const missing = chunk.filter((r) => !byId.has(r.id))
      if (missing.length) {
        await prisma.rubeusLog.createMany({
          data: missing.map((r) => ({ organizationId, clientId, rubeusLogId: r.id, ...columns(r) })),
          skipDuplicates: true,
        })
      }
      for (const r of chunk) {
        const stored = byId.get(r.id)
        status[r.id] = !stored ? "new" : canonicalRow(stored) === canonicalRow(r) ? "same" : "changed"
      }
    }
    return status
  },

  /** Overwrites the stored rows with the searched ones (creates the missing). */
  async sync(organizationId: string, clientId: string, rows: RubeusLogRow[]) {
    const now = new Date()
    await prisma.$transaction(
      rows.map((r) =>
        prisma.rubeusLog.upsert({
          where: { clientId_rubeusLogId: { clientId, rubeusLogId: r.id } },
          create: { organizationId, clientId, rubeusLogId: r.id, ...columns(r) },
          update: { ...columns(r), syncedAt: now },
        })
      )
    )
    return rows.length
  },

  async saveDetail(organizationId: string, clientId: string, detail: RubeusLogDetail) {
    await prisma.rubeusLog.updateMany({
      where: { organizationId, clientId, rubeusLogId: detail.id },
      data: { detail: detail as unknown as Prisma.InputJsonValue },
    })
  },

  async list(organizationId: string, clientId: string, filter: StoredLogFilter, take = 5000): Promise<StoredLog[]> {
    const rows = await prisma.rubeusLog.findMany({
      where: where(organizationId, clientId, filter),
      select: { row: true, detail: true, syncedAt: true },
      orderBy: [{ createdAtRubeus: "desc" }, { rubeusLogId: "desc" }],
      take,
    })
    return rows.map((r) => ({
      row: r.row as unknown as RubeusLogRow,
      detail: (r.detail as unknown as RubeusLogDetail | null) ?? null,
      syncedAt: r.syncedAt.toISOString(),
    }))
  },

  /** Table rows only (no `detail` payloads, which can be large) — for the read-only share view. */
  async listRows(organizationId: string, clientId: string, take = 2000) {
    const rows = await prisma.rubeusLog.findMany({
      where: { organizationId, clientId },
      select: { row: true },
      orderBy: [{ createdAtRubeus: "desc" }, { rubeusLogId: "desc" }],
      take,
    });
    return rows.map((r) => r.row as unknown as RubeusLogRow);
  },

  /** One saved `log-show` payload, or `null` when the log is not this client's or has none saved. */
  async getDetail(organizationId: string, clientId: string, rubeusLogId: number) {
    const found = await prisma.rubeusLog.findFirst({
      where: { organizationId, clientId, rubeusLogId },
      select: { detail: true },
    });
    return (found?.detail as unknown as RubeusLogDetail | null) ?? null;
  },

  count(organizationId: string, clientId: string, filter: StoredLogFilter) {
    return prisma.rubeusLog.count({ where: where(organizationId, clientId, filter) })
  },

  async categories(organizationId: string, clientId: string) {
    const rows = await prisma.rubeusLog.groupBy({
      by: ["categoriesId", "categoriesTitle"],
      where: { organizationId, clientId, categoriesId: { not: null } },
      _count: true,
    })
    return rows.map((r) => ({ id: r.categoriesId!, title: r.categoriesTitle ?? `Categoria ${r.categoriesId}`, count: r._count }))
  },

  async deleteMatching(organizationId: string, clientId: string, filter: StoredLogFilter) {
    const res = await prisma.rubeusLog.deleteMany({ where: where(organizationId, clientId, filter) })
    return res.count
  },
}
