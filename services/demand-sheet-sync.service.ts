import { activeFirst } from "@/lib/list-order"
import { after } from "next/server"
import { prisma } from "@/lib/prisma"
import { logger } from "@/lib/logger"
import { demandBranchWhere } from "@/lib/branches"
import { restrictRuleClients, ruleClientScopeWhere } from "@/lib/client-scope"
import { keptBranchIds } from "@/services/branch.service"
import { mergeSameActivity, toExportRow, type DemandForExport } from "@/lib/export-mappers"
import { GoogleSheetsError, parseSpreadsheetId } from "@/lib/google-sheets"
import type { TimesheetRow, YearMonth } from "@/lib/sheet-timesheet"
import { buildSheetSyncFailedNotification } from "@/lib/notification-types"
import type { ErrorKind } from "@/lib/error-kind"
import { resolveMonthPeriod, resolveReportPeriod } from "@/lib/report-period"
import { computeNextReportRunAt, REPORT_SCHEDULES } from "@/lib/report-schedule"
import { safeOrderBy } from "@/lib/sort"
import { splitByDay } from "@/lib/demand-schedule"
import { auditService } from "@/services/audit.service"
import { isAdminScope, listRecordUsers, visibleWhere } from "@/lib/record-access"
import type { RequestContext } from "@/lib/tenant"
import { notificationService } from "@/services/notification.service"
import { googleSettingsService } from "@/services/google-settings.service"
import { demandIncludeRelations } from "@/services/demand.service"
import type { DemandSheetSyncInput } from "@/schemas/demand-sheet-sync.schema"
import type { BackupSchedule, Prisma } from "@/generated/prisma/client"
import type { ListParams } from "@/types/common"

const SCHEDULER_LOCK = "demand-sheet-sync"
const SORTABLE_FIELDS = new Set(["name", "schedule", "isActive", "lastRunAt"])
/** A demand change waits this long, so a burst of edits (or an import) ends in a single sync. */
const DEBOUNCE_MS = 2 * 60_000

type SyncRecord = NonNullable<Awaited<ReturnType<typeof prisma.demandSheetSync.findFirst>>>

/** What started a run: "Sincronizar agora", the registered frequency, or a demand change. */
export type SheetSyncTrigger = "manual" | "schedule" | "demand"

export interface SheetSyncResult {
  status: "SUCCESS" | "FAILED"
  message: string
}

/**
 * The rows of a demand: one per day it covers, so one that goes past midnight (12/12 20:00 → 13/12 00:30)
 * fills 12/12 with 4h and 13/12 with 0,5h. Each row carries its start minute for the date ordering.
 */
function timesheetRows(d: DemandForExport): (Omit<TimesheetRow, "hours"> & { minutes: number; startMinutes: number })[] {
  const row = toExportRow(d)
  return splitByDay(d).map((part) => ({
    date: part.date,
    startMinutes: part.startMinutes,
    analyst: row["Nome do analista"],
    minutes: part.minutes,
    name: row["Nome da demanda"],
    description: row["Descrição da demanda"],
    requester: row.Solicitante,
    department: row.Setor,
    client: row.Cliente,
  }))
}

/** The month a sync fills on its own. Syncs saved with a non-month period fill the current month. */
const automaticPeriod = (sync: Pick<SyncRecord, "period">, now: Date) =>
  resolveReportPeriod(sync.period === "previousMonth" ? "previousMonth" : "currentMonth", now)

function toData(input: DemandSheetSyncInput) {
  return {
    name: input.name,
    spreadsheetUrl: input.spreadsheetUrl,
    spreadsheetId: parseSpreadsheetId(input.spreadsheetUrl)!,
    period: input.period,
    clientIds: input.clientIds,
    ...(input.branchIds ? { branchIds: input.branchIds } : {}),
    analystIds: input.analystIds,
    schedule: input.schedule as BackupSchedule,
    scheduleTime: input.schedule === "NONE" ? null : input.scheduleTime,
    dayOfMonth: input.schedule === "MONTHLY" ? input.dayOfMonth : null,
    syncOnDemandChange: input.syncOnDemandChange,
    isActive: input.isActive,
    nextRunAt:
      input.isActive && input.schedule !== "NONE"
        ? computeNextReportRunAt(input.schedule as BackupSchedule, new Date(), input.scheduleTime, input.dayOfMonth)
        : null,
  }
}

function errorKindOf(error: unknown): ErrorKind {
  const status = error instanceof GoogleSheetsError ? error.status : undefined
  if (status === 401) return "auth"
  if (status === 403) return "permission"
  if (status && status >= 400) return "http"
  return "unknown"
}

/** Who is asking: admins see every sync; others the ones they created or were released (lib/record-access.ts). */
export type SheetSyncScope = Pick<RequestContext, "organizationId" | "userId" | "role">

const ownedWhere = async (scope: SheetSyncScope): Promise<Prisma.DemandSheetSyncWhereInput> => {
  const visible = await visibleWhere<Prisma.DemandSheetSyncWhereInput>(scope, "SHEET_SYNC")
  const clients = await ruleClientScopeWhere(scope)
  return {
    organizationId: scope.organizationId,
    ...visible,
    ...(clients.length ? { AND: [...[visible.AND ?? []].flat(), ...clients] } : {}),
  }
}

export const demandSheetSyncService = {
  async list(params: ListParams, scope: SheetSyncScope) {
    const page = params.page || 1
    const pageSize = params.pageSize || 10
    const { clientId, schedule, status, lastRunStatus } = (params.filters ?? {}) as Record<string, string | undefined>
    const where: Prisma.DemandSheetSyncWhereInput = {
      ...(await ownedWhere(scope)),
      deletedAt: null,
      ...(params.search ? { name: { contains: params.search, mode: "insensitive" } } : {}),
      // A sync without selected clients covers every client, so it matches any of them.
      ...(clientId ? { OR: [{ clientIds: { isEmpty: true } }, { clientIds: { has: clientId } }] } : {}),
      ...((REPORT_SCHEDULES as readonly string[]).includes(schedule ?? "")
        ? { schedule: schedule as BackupSchedule }
        : {}),
      ...(status ? { isActive: status === "active" } : {}),
      ...(lastRunStatus ? { lastRunStatus } : {}),
    }
    const orderBy =
      params.sort && SORTABLE_FIELDS.has(params.sort.field) ? safeOrderBy(params.sort) : { name: "asc" as const }

    const [data, total] = await Promise.all([
      prisma.demandSheetSync.findMany({ where, orderBy: activeFirst("isActive", orderBy, params.sort), skip: (page - 1) * pageSize, take: pageSize }),
      prisma.demandSheetSync.count({ where }),
    ])
    // Admins see every sync, so they also get who each one belongs to (owner + users it was released to).
    const users = isAdminScope(scope)
      ? await listRecordUsers(scope.organizationId, "SHEET_SYNC", data.map((row) => ({ id: row.id, ownerId: row.createdByUserId })))
      : new Map()
    return {
      data: data.map((row) => ({ ...row, users: users.get(row.id) ?? [] })),
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    }
  },

  /** Unscoped (organization-wide): for the unattended runs of a stored sync. Users go through `getOwned`. */
  async getById(id: string, organizationId: string) {
    return prisma.demandSheetSync.findFirst({ where: { id, organizationId, deletedAt: null } })
  },

  /** The sync, only if the user created it (admins: any of the organization). */
  async getOwned(id: string, scope: SheetSyncScope) {
    return prisma.demandSheetSync.findFirst({ where: { id, ...(await ownedWhere(scope)), deletedAt: null } })
  },

  /** Analysts of a timesheet sync must belong to the organization. */
  async assertAnalysts(analystIds: string[], organizationId: string) {
    if (analystIds.length === 0) return
    const found = await prisma.analyst.count({ where: { organizationId, id: { in: analystIds } } })
    if (found !== new Set(analystIds).size) throw new Error("Analista não encontrado")
  },

  async create(input: DemandSheetSyncInput, scope: SheetSyncScope) {
    await this.assertAnalysts(input.analystIds, scope.organizationId)
    return prisma.demandSheetSync.create({
      data: { ...toData(input), organizationId: scope.organizationId, createdByUserId: scope.userId },
    })
  },

  async update(id: string, input: DemandSheetSyncInput, scope: SheetSyncScope) {
    const existing = await this.getOwned(id, scope)
    if (!existing) throw new Error("Planilha não encontrada")
    await this.assertAnalysts(input.analystIds, scope.organizationId)
    const branchIds = input.branchIds ?? (await keptBranchIds(existing.branchIds, input.clientIds))
    return prisma.demandSheetSync.update({ where: { id }, data: toData({ ...input, branchIds }) })
  },

  async setActive(id: string, isActive: boolean, scope: SheetSyncScope) {
    const existing = await this.getOwned(id, scope)
    if (!existing) throw new Error("Planilha não encontrada")
    const nextRunAt =
      isActive && existing.schedule !== "NONE"
        ? computeNextReportRunAt(existing.schedule, new Date(), existing.scheduleTime, existing.dayOfMonth)
        : null
    return prisma.demandSheetSync.update({ where: { id }, data: { isActive, nextRunAt, pendingSyncAt: null } })
  },

  async remove(id: string, scope: SheetSyncScope) {
    if (!(await this.getOwned(id, scope))) throw new Error("Planilha não encontrada")
    await prisma.demandSheetSync.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false, nextRunAt: null, pendingSyncAt: null },
    })
  },

  /** Soft-deletes the organization's syncs among `ids`; returns the ones actually removed. */
  async removeMany(ids: string[], scope: SheetSyncScope) {
    const { organizationId } = scope
    const found = await prisma.demandSheetSync.findMany({
      where: { id: { in: ids }, ...(await ownedWhere(scope)), deletedAt: null },
      select: { id: true },
    })
    const deletedIds = found.map((s) => s.id)
    if (deletedIds.length) {
      await prisma.demandSheetSync.updateMany({
        where: { id: { in: deletedIds }, organizationId },
        data: { deletedAt: new Date(), isActive: false, nextRunAt: null, pendingSyncAt: null },
      })
    }
    return deletedIds
  },

  /**
   * The month's demands (of the selected clients/analysts) in date order, for its tab
   * ("Outubro26") — lib/sheet-timesheet.ts. The month is `reference` when one was chosen,
   * otherwise the sync's own period.
   */
  async buildTimesheet(
    sync: Pick<SyncRecord, "organizationId" | "clientIds" | "analystIds" | "period"> & { branchIds?: string[] },
    now: Date,
    reference?: YearMonth
  ) {
    const period = reference ? resolveMonthPeriod(reference) : automaticPeriod(sync, now)
    const demands = await prisma.demand.findMany({
      where: {
        organizationId: sync.organizationId,
        deletedAt: null,
        date: { gte: period.gte, lt: period.lt },
        ...(sync.clientIds.length ? { clientId: { in: sync.clientIds } } : {}),
        ...demandBranchWhere(sync.branchIds),
        ...(sync.analystIds.length ? { demandAnalysts: { some: { analystId: { in: sync.analystIds } } } } : {}),
      },
      orderBy: [{ date: "asc" }, { startTime: "asc" }, { createdAt: "asc" }],
      include: demandIncludeRelations,
    })
    return {
      period,
      sheet: {
        month: { year: period.gte.getUTCFullYear(), month: period.gte.getUTCMonth() + 1 },
        periodLabel: `${period.startLabel} a ${period.endLabel}`,
        rows: mergeSameActivity(
          demands
            .flatMap(timesheetRows)
            // Stable: rows of the same date and start keep the query order.
            .sort((a, b) => a.date.getTime() - b.date.getTime() || a.startMinutes - b.startMinutes),
          (r) => [String(r.date.getTime()), r.analyst, r.name, r.description, r.requester, r.department, r.client]
        )
          // Exact value: the tab's number format rounds the display, its SUM must not add rounded rows.
          .map(({ startMinutes, minutes, ...row }) => (void startMinutes, { ...row, hours: minutes / 60 })),
      },
      demandCount: demands.length,
    }
  },

  /**
   * Fills the month tab of the spreadsheet. Records the outcome; scheduled runs re-anchor `nextRunAt` (even on
   * failure, so a broken sync never fires in a tight loop). Runs of the sync's own month clear `pendingSyncAt`;
   * a run of another `reference` month keeps it, since that update is still owed.
   * An automatic failure notifies the organization only when the previous run did not fail already.
   */
  async run(
    id: string,
    organizationId: string,
    options: { trigger: SheetSyncTrigger; userId?: string; now?: Date; reference?: YearMonth }
  ): Promise<SheetSyncResult> {
    const sync = await this.getById(id, organizationId)
    if (!sync) throw new Error("Planilha não encontrada")
    const now = options.now ?? new Date()

    let result: SheetSyncResult
    let failure: unknown = null
    try {
      const { client } = await googleSettingsService.getClient(organizationId)
      const cut = await restrictRuleClients(organizationId, sync.clientIds, [sync.createdByUserId, options.userId])
      if (cut && !cut.length) throw new Error("Nenhum cliente desta planilha está liberado para o usuário")
      const { period, sheet, demandCount } = await this.buildTimesheet(cut ? { ...sync, clientIds: cut } : sync, now, options.reference)
      const { tabTitle, created } = await client.writeMonthlyTimesheet(sync.spreadsheetId, sheet)
      result = {
        status: "SUCCESS",
        message: `${demandCount} demanda(s) na aba ${tabTitle}${created ? " (criada)" : ""} — ${period.label}`,
      }
    } catch (error) {
      failure = error
      result = { status: "FAILED", message: (error as Error).message }
    }

    const coversAutomaticMonth =
      !options.reference || resolveMonthPeriod(options.reference).slug === automaticPeriod(sync, now).slug
    await prisma.demandSheetSync.update({
      where: { id },
      data: {
        lastRunAt: now,
        lastRunStatus: result.status,
        lastRunMessage: result.message,
        ...(coversAutomaticMonth ? { pendingSyncAt: null } : {}),
        ...(options.trigger === "schedule"
          ? {
              nextRunAt:
                sync.isActive && sync.schedule !== "NONE"
                  ? computeNextReportRunAt(sync.schedule, now, sync.scheduleTime, sync.dayOfMonth)
                  : null,
            }
          : {}),
      },
    })
    await auditService.log({
      action: "SYNC_SHEET",
      entity: "DemandSheetSync",
      entityId: id,
      organizationId,
      // An unattended run is logged as its creator's, so it shows in their (and their clients') audit trail.
      userId: options.userId ?? sync.createdByUserId ?? undefined,
      newData: { name: sync.name, trigger: options.trigger, ...result },
    })
    if (failure && options.trigger !== "manual" && sync.lastRunStatus !== "FAILED") {
      const clientName =
        sync.clientIds.length === 1
          ? (await prisma.client.findUnique({ where: { id: sync.clientIds[0] }, select: { name: true } }))?.name
          : undefined
      await notificationService.broadcastForEvent(
        organizationId,
        { clientIds: sync.clientIds, ownerUserId: sync.createdByUserId },
        buildSheetSyncFailedNotification({
          syncName: sync.name,
          errorMessage: result.message,
          errorKind: errorKindOf(failure),
          url: sync.spreadsheetUrl,
          clientId: sync.clientIds.length === 1 ? sync.clientIds[0] : undefined,
          clientName,
        })
      )
    }
    return result
  },

  /**
   * Called after demands change (create/edit/duplicate/import/delete): pushes `pendingSyncAt` of
   * the active syncs covering those clients, after the response is sent. Pass `demandIds` when the
   * clients are not at hand (soft-deleted demands still carry their client).
   */
  scheduleDemandsChanged(organizationId: string, target: { clientIds?: string[]; demandIds?: string[] }) {
    after(async () => {
      try {
        const fromDemands = target.demandIds?.length
          ? await prisma.demand.findMany({
              where: { organizationId, id: { in: target.demandIds } },
              select: { clientId: true },
            })
          : []
        const clientIds = [...new Set([...(target.clientIds ?? []), ...fromDemands.map((d) => d.clientId)])]
        if (clientIds.length === 0) return
        await prisma.demandSheetSync.updateMany({
          where: {
            organizationId,
            deletedAt: null,
            isActive: true,
            syncOnDemandChange: true,
            OR: [{ clientIds: { isEmpty: true } }, { clientIds: { hasSome: clientIds } }],
          },
          data: { pendingSyncAt: new Date(Date.now() + DEBOUNCE_MS) },
        })
      } catch (error) {
        logger.error("Falha ao agendar a atualização das planilhas Google", { error: (error as Error).message })
      }
    })
  },

  /** Scheduler tick (`/api/cron/sheet-sync` or the in-process poller): due schedules and debounced
   *  demand changes, one queued job each, under a Redis lock (lib/locks.ts). */
  async runDue() {
    const { withLock } = await import("@/lib/locks")
    const { enqueue } = await import("@/lib/jobs")
    const outcome = await withLock(SCHEDULER_LOCK, 55_000, async () => {
      const now = new Date()
      const due = await prisma.demandSheetSync.findMany({
        where: {
          deletedAt: null,
          isActive: true,
          OR: [{ schedule: { not: "NONE" }, nextRunAt: { lte: now } }, { pendingSyncAt: { lte: now } }],
        },
        select: { id: true, organizationId: true, nextRunAt: true, pendingSyncAt: true, schedule: true },
      })
      for (const sync of due) {
        try {
          // Only a due schedule re-anchors nextRunAt; a demand-change sync leaves it as it is.
          const scheduled = sync.schedule !== "NONE" && !!sync.nextRunAt && sync.nextRunAt <= now
          const anchor = (scheduled ? sync.nextRunAt : sync.pendingSyncAt)?.getTime() ?? 0
          await enqueue(
            "sheet-sync.run",
            { syncId: sync.id, trigger: scheduled ? "schedule" : "demand" },
            { organizationId: sync.organizationId, dedupeId: `sheet-sync:${sync.id}:${anchor}` }
          )
        } catch (error) {
          logger.error("Falha ao enfileirar a atualização da planilha Google", {
            syncId: sync.id,
            error: (error as Error).message,
          })
        }
      }
      return due.length
    })
    return { processed: outcome.skipped ? 0 : outcome.value }
  },
}
