import { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"
import { startOfAppDay } from "@/lib/app-time"
import { isDownloadUrl } from "@/lib/rubeus-logs/format"
import { downloadLogFileText } from "@/lib/rubeus-logs/server/download-payload"
import { openPayload, sealPayload } from "@/lib/rubeus-logs/server/payload-box"
import {
  canonicalRow,
  parseRubeusDate,
  type StoredLog,
  type StoredLogFilter,
  type StoredLogStatus,
} from "@/lib/rubeus-logs/stored"
import type { RubeusLogDetail, RubeusLogRow } from "@/lib/rubeus-logs/types"
import { rubeusErrorGroupService } from "@/services/rubeus-error-group.service"

const CHUNK = 1000
const DAY_MS = 24 * 60 * 60 * 1000

/** Days the sent/returned content is kept when the routine settings don't say otherwise. */
export const DEFAULT_PAYLOAD_RETENTION_DAYS = 30

export type PayloadOrigin = "MANUAL" | "ROUTINE"

type PayloadField = {
  enc: string | null
  source: "inline" | "file" | "unavailable" | null
  size: number
  truncated: boolean
}

/** The content of one `sent`/`result`: a file link is downloaded now, since it stops working in ~2h. */
async function sealField(value: string | null | undefined, signal?: AbortSignal): Promise<PayloadField> {
  if (!value) return { enc: null, source: null, size: 0, truncated: false }
  const fromFile = isDownloadUrl(value)
  const text = fromFile ? await downloadLogFileText(value.trim(), signal) : value
  if (text === null) return { enc: null, source: "unavailable", size: 0, truncated: false }
  const sealed = sealPayload(text)
  return { enc: sealed.enc, source: fromFile ? "file" : "inline", size: sealed.size, truncated: sealed.truncated }
}

type PayloadRow = {
  sentEnc: string | null
  resultEnc: string | null
  sentSource: string | null
  resultSource: string | null
  sentTruncated: boolean
  resultTruncated: boolean
  origin: string
  purgedAt: Date | null
}

/** Stored metadata + decrypted content, in the shape the log dialog and the exports read. */
function mergeDetail(metadata: RubeusLogDetail, payload: PayloadRow | null): RubeusLogDetail {
  // Saved before payloads existed: still inside the JSON until the cleanup moves it.
  if (!payload) return metadata
  return {
    ...metadata,
    sent: payload.sentEnc ? openPayload(payload.sentEnc) : null,
    result: payload.resultEnc ? openPayload(payload.resultEnc) : null,
    sent_from_file: payload.sentSource === "file",
    result_from_file: payload.resultSource === "file",
    sent_truncated: payload.sentTruncated,
    result_truncated: payload.resultTruncated,
    purged: !!payload.purgedAt,
  }
}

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

export function where(organizationId: string, clientId: string, f: StoredLogFilter & { crmKey?: string }): Prisma.RubeusLogWhereInput {
  const and: Prisma.RubeusLogWhereInput[] = []
  if (f.crmKey !== undefined) and.push({ crmKey: f.crmKey })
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
  if (f.from) and.push({ createdAtRubeus: { gte: startOfAppDay(new Date(`${f.from}T00:00:00.000Z`)) } })
  if (f.to) and.push({ createdAtRubeus: { lt: startOfAppDay(new Date(Date.parse(`${f.to}T00:00:00.000Z`) + DAY_MS)) } })
  return { organizationId, clientId, AND: and }
}

export const rubeusLogStoreService = {
  /**
   * Stores the logs the client doesn't have yet and reports, per Rubeus log id, whether it was new,
   * identical to the stored one or different (the stored row is kept — syncing is explicit).
   */
  async storeNew(
    organizationId: string,
    clientId: string,
    rows: RubeusLogRow[],
    crmKey = ""
  ): Promise<Record<number, StoredLogStatus>> {
    const status: Record<number, StoredLogStatus> = {}
    const unique = [...new Map(rows.map((r) => [r.id, r])).values()]
    for (let i = 0; i < unique.length; i += CHUNK) {
      const chunk = unique.slice(i, i + CHUNK)
      const existing = await prisma.rubeusLog.findMany({
        where: { clientId, organizationId, crmKey, rubeusLogId: { in: chunk.map((r) => r.id) } },
        select: { rubeusLogId: true, row: true },
      })
      const byId = new Map(existing.map((e) => [e.rubeusLogId, e.row as unknown as RubeusLogRow]))
      const missing = chunk.filter((r) => !byId.has(r.id))
      if (missing.length) {
        await prisma.rubeusLog.createMany({
          data: missing.map((r) => ({ organizationId, clientId, crmKey, rubeusLogId: r.id, ...columns(r) })),
          skipDuplicates: true,
        })
      }
      for (const r of chunk) {
        const stored = byId.get(r.id)
        status[r.id] = !stored ? "new" : canonicalRow(stored) === canonicalRow(r) ? "same" : "changed"
      }
    }
    await rubeusErrorGroupService.assignPending(organizationId, clientId)
    return status
  },

  /** Overwrites the stored rows with the searched ones (creates the missing). */
  async sync(organizationId: string, clientId: string, rows: RubeusLogRow[], crmKey = "") {
    const now = new Date()
    await prisma.$transaction(
      rows.map((r) =>
        prisma.rubeusLog.upsert({
          where: { clientId_crmKey_rubeusLogId: { clientId, crmKey, rubeusLogId: r.id } },
          create: { organizationId, clientId, crmKey, rubeusLogId: r.id, ...columns(r) },
          update: { ...columns(r), syncedAt: now },
        })
      )
    )
    await rubeusErrorGroupService.assignPending(organizationId, clientId)
    return rows.length
  },

  /**
   * Saves the `log-show` of a stored log: metadata in clear, sent/returned content encrypted in
   * `RubeusLogPayload` for `retentionDays`. Returns false when the client doesn't have the log.
   */
  async saveDetail(
    organizationId: string,
    clientId: string,
    detail: RubeusLogDetail,
    {
      origin = "MANUAL",
      retentionDays = DEFAULT_PAYLOAD_RETENTION_DAYS,
      signal,
      crmKey = "",
    }: { origin?: PayloadOrigin; retentionDays?: number; signal?: AbortSignal; crmKey?: string } = {}
  ): Promise<boolean> {
    const log = await prisma.rubeusLog.findFirst({
      where: { organizationId, clientId, crmKey, rubeusLogId: detail.id },
      select: { id: true, payload: { select: { origin: true } } },
    })
    if (!log) return false
    const { sent, result, sent_from_file, result_from_file, sent_truncated, result_truncated, purged, ...metadata } =
      detail
    // A detail that came back from storage already carries the content, not the link: nothing to rewrite.
    if (sent_from_file !== undefined || result_from_file !== undefined || purged) return false
    const [sentField, resultField] = await Promise.all([sealField(sent, signal), sealField(result, signal)])
    const data = {
      sentEnc: sentField.enc,
      sentSource: sentField.source,
      sentSize: sentField.size,
      sentTruncated: sentField.truncated,
      resultEnc: resultField.enc,
      resultSource: resultField.source,
      resultSize: resultField.size,
      resultTruncated: resultField.truncated,
      // What a person already saved stays theirs when the routine refreshes it.
      origin: log.payload?.origin === "MANUAL" ? "MANUAL" : origin,
      fetchedAt: new Date(),
      expiresAt: new Date(Date.now() + retentionDays * DAY_MS),
      purgedAt: null,
    }
    await prisma.$transaction([
      prisma.rubeusLog.update({
        where: { id: log.id },
        data: { detail: { ...metadata, sent: null, result: null } as unknown as Prisma.InputJsonValue },
      }),
      prisma.rubeusLogPayload.upsert({ where: { logId: log.id }, create: { logId: log.id, ...data }, update: data }),
    ])
    return true
  },

  /** Removes the content past its retention; the log, its metadata and the counts stay. */
  async purgeExpired(now = new Date()) {
    const result = await prisma.rubeusLogPayload.updateMany({
      where: { purgedAt: null, expiresAt: { lt: now } },
      data: { sentEnc: null, resultEnc: null, purgedAt: now },
    })
    return result.count
  },

  /** Encrypts the content of details saved before `RubeusLogPayload` existed (idempotent, in batches). */
  async migrateLegacyDetails(batch = 200) {
    const rows = await prisma.rubeusLog.findMany({
      where: { detail: { not: Prisma.AnyNull }, payload: null },
      select: { organizationId: true, clientId: true, crmKey: true, detail: true },
      take: batch,
    })
    for (const row of rows) {
      await this.saveDetail(row.organizationId, row.clientId, row.detail as unknown as RubeusLogDetail, { crmKey: row.crmKey })
    }
    return rows.length
  },

  async list(organizationId: string, clientId: string, filter: StoredLogFilter & { crmKey?: string }, take = 5000): Promise<StoredLog[]> {
    const filtered = where(organizationId, clientId, filter)
    const rows = await prisma.rubeusLog.findMany({
      where: filtered,
      select: { row: true, rubeusLogId: true, syncedAt: true, crmKey: true },
      orderBy: [{ createdAtRubeus: "desc" }, { rubeusLogId: "desc" }],
      take,
    })
    // Which of the rows on screen have a detail — never every detailed log the filter matches.
    const detailed = await prisma.rubeusLog.findMany({
      where: {
        organizationId,
        clientId,
        rubeusLogId: { in: rows.map((r) => r.rubeusLogId) },
        detail: { not: Prisma.AnyNull },
      },
      select: { rubeusLogId: true, crmKey: true },
    })
    const withDetail = new Set(detailed.map((r) => `${r.crmKey}:${r.rubeusLogId}`))
    return rows.map((r) => ({
      row: r.row as unknown as RubeusLogRow,
      crmKey: r.crmKey,
      hasDetail: withDetail.has(`${r.crmKey}:${r.rubeusLogId}`),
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
    })
    return rows.map((r) => r.row as unknown as RubeusLogRow)
  },

  /** One saved `log-show`, decrypted, or `null` when the log is not this client's or has none saved. */
  async getDetail(organizationId: string, clientId: string, rubeusLogId: number, crmKey?: string) {
    const [detail] = await this.getDetails(organizationId, clientId, [rubeusLogId], { crmKey })
    return detail ?? null
  },

  /** Like `getDetail` for several logs. `share` hides what only the routine fetched. */
  async getDetails(organizationId: string, clientId: string, rubeusLogIds: number[], { share = false, crmKey }: { share?: boolean; crmKey?: string } = {}) {
    const rows = await prisma.rubeusLog.findMany({
      where: { organizationId, clientId, crmKey, rubeusLogId: { in: rubeusLogIds }, detail: { not: Prisma.AnyNull } },
      select: { detail: true, payload: true },
      // shortcut: without a key, the same id in two CRMs yields both, the client's own first.
      orderBy: { crmKey: "asc" },
    })
    return rows.map((row) => {
      const detail = mergeDetail(row.detail as unknown as RubeusLogDetail, row.payload)
      if (!share) return detail
      const routine = row.payload?.origin === "ROUTINE"
      return {
        ...detail,
        // Files stay inside the app, as before payloads were stored.
        sent: routine || detail.sent_from_file ? null : detail.sent,
        result: routine || detail.result_from_file ? null : detail.result,
      }
    })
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
    return rows.map((r) => ({
      id: r.categoriesId!,
      title: r.categoriesTitle ?? `Categoria ${r.categoriesId}`,
      count: r._count,
    }))
  },

  async deleteMatching(organizationId: string, clientId: string, filter: StoredLogFilter) {
    const res = await prisma.rubeusLog.deleteMany({ where: where(organizationId, clientId, filter) })
    return res.count
  },
}
