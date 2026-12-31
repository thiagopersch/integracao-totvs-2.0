import { membersOf } from "@/lib/membership"
import type { Prisma, RubeusSyncRun } from "@/generated/prisma/client"
import { classifyError, type ErrorKind } from "@/lib/error-kind"
import { getIntegrationConfig } from "@/lib/integration-config"
import { withLock } from "@/lib/locks"
import { logger } from "@/lib/logger"
import { buildRubeusSyncFailedNotification } from "@/lib/notification-types"
import { prisma } from "@/lib/prisma"
import type { RubeusEnvironment } from "@/lib/rubeus-account/server/account"
import type { StoredCookie } from "@/lib/rubeus-account/server/cookie-jar"
import { RubeusAccountError } from "@/lib/rubeus-account/server/errors"
import { findEnvironment } from "@/lib/rubeus-account/server/match"
import { listActivePortals } from "@/lib/ps-docs/server/portal-structure"
import { filterLogsByPortals, showLog, timeoutMessage } from "@/lib/rubeus-logs/server/logs-api"
import { rubeusGateway, type RoutineGateway } from "@/lib/rubeus-routine/gateway"
import { nextDailyRun, pickDetails, routineWindow } from "@/lib/rubeus-routine/plan"
import { decryptSecret, encryptSecret } from "@/lib/secret-box"
import { clientHealthService } from "@/services/client-health.service"
import { notificationService } from "@/services/notification.service"
import { rubeusCredentialService } from "@/services/rubeus-credential.service"
import { rubeusLogStoreService } from "@/services/rubeus-log-store.service"

/**
 * Daily search of the error logs of every client in Rubeus, with one saved Rubeus account:
 * one login per run, then one client at a time (each its own background job that queues the next),
 * to keep the load on Rubeus low and each execution short.
 */

const ITEM_BUDGET_MS = 600_000
const STALE_ITEM_MS = 15 * 60_000
const IDLE_RUN_MS = 5 * 60_000
const MAX_ATTEMPTS = 2
/** This many clients in a row failing to answer means Rubeus is down: stop insisting. */
const UPSTREAM_STREAK = 3
const MAX_DETAIL_FAILURES = 3
const UPSTREAM_KINDS: ErrorKind[] = ["connection", "timeout", "http"]

export type RoutineTrigger = "SCHEDULE" | "MANUAL"

export type RoutineDeps = {
  gateway?: RoutineGateway
  /** Queues one client of a run. */
  enqueueItem?: (organizationId: string, runId: string, itemId: string, dedupeId: string) => Promise<void>
  now?: () => Date
}

export class RoutineError extends Error {}

export const ROUTINE_DEFAULTS = {
  credentialId: null as string | null,
  enabled: false,
  runTime: "08:00",
  nextRunAt: null as Date | null,
  backfillDays: 7,
  maxDetailsPerClient: 30,
  retentionDays: 30,
  spikeMinErrors: 10,
  spikeFactor: 2,
}

export type RoutineSettingsInput = Omit<typeof ROUTINE_DEFAULTS, "nextRunAt">

type Session = { cookies: StoredCookie[]; environments: Record<string, RubeusEnvironment>; relogged: boolean }

const sealSession = (session: Session) => encryptSecret(JSON.stringify(session))
const openSession = (value: string) => JSON.parse(decryptSecret(value)) as Session

const defaultEnqueue: NonNullable<RoutineDeps["enqueueItem"]> = async (organizationId, runId, itemId, dedupeId) => {
  const { enqueue } = await import("@/lib/jobs")
  await enqueue("rubeus.sync-client", { runId, itemId }, { organizationId, dedupeId })
}

async function gatewayFor(organizationId: string, deps: RoutineDeps) {
  if (deps.gateway) return deps.gateway
  const { timeoutMs } = await getIntegrationConfig(organizationId, "RUBEUS")
  return rubeusGateway(timeoutMs)
}

type Failure = { message: string; errorKind: ErrorKind; abort: boolean; expired: boolean }

/** What a failure means for the run. Messages are shown and stored: never request data. */
function failureOf(error: unknown): Failure {
  const base = { abort: false, expired: false }
  if (error instanceof RubeusAccountError) {
    if (error.kind === "credentials" || error.kind === "two_factor")
      return { ...base, message: error.message, errorKind: "auth", abort: true }
    if (error.kind === "rate_limited") return { ...base, message: error.message, errorKind: "http", abort: true }
    if (error.kind === "expired") {
      // Step and HTTP status (never a URL) so the history says where Rubeus refused the session.
      const { step, status } = error.details
      const where = [step, status && `HTTP ${status}`].filter(Boolean).join(", ")
      return {
        ...base,
        message: where ? `${error.message} (${where})` : error.message,
        errorKind: "auth",
        expired: true,
      }
    }
    return { ...base, message: error.message, errorKind: classifyError(error) }
  }
  if ((error as { response?: { status?: number } } | null)?.response?.status === 429) {
    return { ...base, message: "A Rubeus bloqueou novas consultas por enquanto.", errorKind: "http", abort: true }
  }
  const err = error as Error
  // Database errors can quote the row being written.
  const safe = !err?.message || err.name.startsWith("Prisma") ? "Falha inesperada ao processar o cliente" : err.message
  return { ...base, message: (timeoutMessage(error) ?? safe).slice(0, 300), errorKind: classifyError(error) }
}

async function signIn(organizationId: string, credentialId: string, gateway: RoutineGateway) {
  const credentials = await rubeusCredentialService.getForLogin(credentialId, organizationId)
  try {
    const result = await gateway.signIn(credentials)
    await rubeusCredentialService.recordCheck(credentialId, organizationId, null)
    return result
  } catch (error) {
    await rubeusCredentialService.recordCheck(credentialId, organizationId, failureOf(error).message)
    throw error
  }
}

async function notifyRun(run: RubeusSyncRun) {
  const failed = await prisma.rubeusSyncItem.findMany({
    where: { runId: run.id, status: "FAILED" },
    select: { clientId: true, error: true, errorKind: true, client: { select: { name: true } } },
  })
  if (!run.error && !failed.length) return
  const users = await prisma.user.findMany({
    where: {
      ...membersOf(run.organizationId),
      userRoles: {
        some: { role: { organizationId: run.organizationId, rolePermissions: { some: { permission: { resource: "rubeus_routine", action: "read" } } } } },
      },
    },
    select: { id: true, allowedClients: { select: { clientId: true } } },
  })
  for (const user of users) {
    const allowed = new Set(user.allowedClients.map((c) => c.clientId))
    const visible = failed.filter((item) => allowed.has(item.clientId))
    if (!run.error && !visible.length) continue
    const notification = buildRubeusSyncFailedNotification({
      clients: visible.map((item) => ({ id: item.clientId, name: item.client.name })),
      runError: run.error,
      errorMessage: run.error ?? visible[0].error ?? "Falha ao buscar os logs",
      errorKind: (run.errorKind ?? visible[0]?.errorKind ?? "unknown") as ErrorKind,
    })
    await notificationService.create({ organizationId: run.organizationId, userId: user.id, ...notification })
  }
}

/** Closes the run once (concurrent callers find it already closed) and sends its single summary. */
async function finishRun(runId: string, abort?: { message: string; errorKind: ErrorKind }) {
  if (abort) {
    await prisma.rubeusSyncItem.updateMany({
      where: { runId, status: { in: ["PENDING", "RUNNING"] } },
      data: { status: "SKIPPED", error: "Execução interrompida", finishedAt: new Date() },
    })
  }
  const counts = await prisma.rubeusSyncItem.groupBy({ by: ["status"], where: { runId }, _count: true })
  const count = (status: string) => counts.find((c) => c.status === status)?._count ?? 0
  const status = abort || (count("FAILED") && !count("DONE")) ? "FAILED" : count("FAILED") ? "PARTIAL" : "DONE"
  const closed = await prisma.rubeusSyncRun.updateMany({
    where: { id: runId, status: "RUNNING" },
    data: {
      status,
      sessionEnc: null,
      finishedAt: new Date(),
      error: abort?.message ?? null,
      errorKind: abort?.errorKind ?? null,
    },
  })
  if (!closed.count) return
  const run = await prisma.rubeusSyncRun.findUniqueOrThrow({ where: { id: runId } })
  await notifyRun(run).catch((error) =>
    logger.error("Falha ao notificar a rotina Rubeus", { error: (error as Error).message })
  )
}

/** Queues the next client of the run, or closes it when none is left. */
async function advance(organizationId: string, runId: string, deps: RoutineDeps) {
  const next = await prisma.rubeusSyncItem.findFirst({
    where: { runId, status: "PENDING" },
    orderBy: { client: { name: "asc" } },
    select: { id: true, attempts: true },
  })
  if (next)
    return (deps.enqueueItem ?? defaultEnqueue)(organizationId, runId, next.id, `rubeus:${next.id}:${next.attempts}`)
  const running = await prisma.rubeusSyncItem.count({ where: { runId, status: "RUNNING" } })
  if (!running) await finishRun(runId)
}

/** The search itself, for one client with its portal open. Returns what the history shows. */
async function collect(params: {
  organizationId: string
  clientId: string
  client: Awaited<ReturnType<RoutineGateway["openPortal"]>>["client"]
  window: { from: string; to: string }
  maxDetails: number
  retentionDays: number
  startedAt: number
  timeoutMs?: number
}) {
  const { organizationId, clientId, client, window, maxDetails, retentionDays, startedAt } = params
  const { portals } = await listActivePortals(client)
  const empty = {
    found: 0,
    newLogs: 0,
    detailsFetched: 0,
    detailsPending: 0,
    error: null as string | null,
    errorKind: null as ErrorKind | null,
  }
  if (!portals.length) return empty

  const { logs, failed } = await filterLogsByPortals(
    client,
    portals.map(([portalId]) => ({ portalId })),
    { typeIds: [1], from: window.from, to: window.to, timeoutMs: params.timeoutMs }
  )
  if (failed.length === portals.length) throw failed[0].error
  const stored = await rubeusLogStoreService.storeNew(organizationId, clientId, logs)
  const newLogs = Object.values(stored).filter((s) => s === "new").length

  const done = await prisma.rubeusLog.findMany({
    where: { clientId, organizationId, crmKey: "", rubeusLogId: { in: logs.map((l) => l.id) }, payload: { isNot: null } },
    select: { rubeusLogId: true },
  })
  const { selected, pending } = pickDetails(logs, new Set(done.map((d) => d.rubeusLogId)), maxDetails)
  let detailsFetched = 0
  let detailFailures = 0
  for (const row of selected) {
    if (Date.now() - startedAt > ITEM_BUDGET_MS || detailFailures >= MAX_DETAIL_FAILURES) break
    try {
      const detail = await showLog(client, { categoriesId: row.categories_id!, id: row.id })
      await rubeusLogStoreService.saveDetail(
        organizationId,
        clientId,
        { ...detail, id: row.id },
        { origin: "ROUTINE", retentionDays }
      )
      detailsFetched++
    } catch (error) {
      if (failureOf(error).abort) throw error
      detailFailures++
    }
  }

  // A portal that didn't answer keeps the client "failed", so the next window reads the period again.
  const failure = failed.length ? failureOf(failed[0].error) : null
  return {
    found: logs.length,
    newLogs,
    detailsFetched,
    detailsPending: pending + (selected.length - detailsFetched),
    error: failure ? `${failed.length} de ${portals.length} portal(is) não responderam: ${failure.message}` : null,
    errorKind: failure?.errorKind ?? null,
  }
}

export const rubeusRoutineService = {
  async getSettings(organizationId: string) {
    const row = await prisma.rubeusRoutineSettings.findUnique({ where: { organizationId } })
    return row ?? ROUTINE_DEFAULTS
  },

  async saveSettings(organizationId: string, input: RoutineSettingsInput, now = new Date()) {
    if (input.credentialId) {
      const credential = await prisma.rubeusCredential.findFirst({
        where: { id: input.credentialId, organizationId, deletedAt: null, isActive: true },
        select: { id: true },
      })
      if (!credential) throw new RoutineError("Conta Rubeus não encontrada ou inativa")
    }
    if (input.enabled && !input.credentialId) throw new RoutineError("Escolha a conta Rubeus antes de ligar a rotina")
    const data = { ...input, nextRunAt: input.enabled ? nextDailyRun(now, input.runTime) : null }
    return prisma.rubeusRoutineSettings.upsert({
      where: { organizationId },
      create: { organizationId, ...data },
      update: data,
    })
  },

  /**
   * Signs in once and queues the clients. `clientIds` limits the run (a manual one, or the clients
   * the person may see); without it every active client takes part.
   */
  async startRun(
    input: {
      organizationId: string
      trigger: RoutineTrigger
      createdById?: string
      clientIds?: string[]
      maxDetails?: number
      ignoreOptOut?: boolean
    },
    deps: RoutineDeps = {}
  ): Promise<{ runId: string }> {
    const { organizationId } = input
    const outcome = await withLock(`rubeus-routine:start:${organizationId}`, 2 * 60_000, async () => {
      const settings = await this.getSettings(organizationId)
      if (!settings.credentialId) throw new RoutineError("Escolha a conta Rubeus da rotina antes de executar")
      if (await prisma.rubeusSyncRun.count({ where: { organizationId, status: "RUNNING" } })) {
        throw new RoutineError("Já há uma execução em andamento")
      }
      const clients = await prisma.client.findMany({
        where: {
          organizationId,
          deletedAt: null,
          status: true,
          ...(input.clientIds ? { id: { in: input.clientIds } } : {}),
        },
        select: { id: true, linkCrm: true, rubeusRoutineEnabled: true },
      })
      if (!clients.length) throw new RoutineError("Nenhum cliente ativo para executar")

      const run = await prisma.rubeusSyncRun.create({
        data: {
          organizationId,
          trigger: input.trigger,
          createdById: input.createdById,
          maxDetails: input.maxDetails ?? settings.maxDetailsPerClient,
        },
      })
      try {
        const gateway = await gatewayFor(organizationId, deps)
        const { cookies, environments } = await signIn(organizationId, settings.credentialId, gateway)
        const matched: Session["environments"] = {}
        const items: Prisma.RubeusSyncItemCreateManyInput[] = clients.map((client) => {
          const environment = findEnvironment(client.linkCrm, environments)
          const skip =
            !input.ignoreOptOut && !client.rubeusRoutineEnabled
              ? "Cliente fora da rotina"
              : !client.linkCrm?.trim()
                ? "Cliente sem link de CRM cadastrado"
                : !environment
                  ? "A conta Rubeus não tem acesso ao CRM deste cliente"
                  : environment.blocked
                    ? "Ambiente bloqueado na Rubeus"
                    : null
          if (!skip) matched[client.id] = environment!
          return { runId: run.id, clientId: client.id, status: skip ? "SKIPPED" : "PENDING", error: skip }
        })
        await prisma.rubeusSyncItem.createMany({ data: items })
        await prisma.rubeusSyncRun.update({
          where: { id: run.id },
          data: { sessionEnc: sealSession({ cookies, environments: matched, relogged: false }) },
        })
        await advance(organizationId, run.id, deps)
      } catch (error) {
        const failure = failureOf(error)
        await finishRun(run.id, failure)
        throw new RoutineError(failure.message)
      }
      return { runId: run.id }
    })
    if (outcome.skipped) throw new RoutineError("Já há uma execução em andamento")
    return outcome.value
  },

  /** One client of a run (job `rubeus.sync-client`). Failures are recorded, never thrown. */
  async processItem(runId: string, itemId: string, deps: RoutineDeps = {}) {
    const run = await prisma.rubeusSyncRun.findUnique({ where: { id: runId } })
    if (!run || run.status !== "RUNNING" || !run.sessionEnc) return { skipped: true }
    const { organizationId } = run
    const now = deps.now?.() ?? new Date()
    // Claim: a redelivered job or the watchdog can't process the same client twice.
    const claimed = await prisma.rubeusSyncItem.updateMany({
      where: { id: itemId, runId, status: "PENDING" },
      data: { status: "RUNNING", startedAt: now, attempts: { increment: 1 } },
    })
    if (!claimed.count) return { skipped: true }
    const item = await prisma.rubeusSyncItem.findUniqueOrThrow({ where: { id: itemId } })
    const settings = await this.getSettings(organizationId)
    const lastSuccess = await prisma.rubeusSyncItem.findFirst({
      where: { clientId: item.clientId, status: "DONE", run: { organizationId } },
      orderBy: { finishedAt: "desc" },
      select: { startedAt: true },
    })
    const window = routineWindow(now, lastSuccess?.startedAt ?? null, settings.backfillDays)
    const startedAt = Date.now()
    let requestCount = 0
    let session = openSession(run.sessionEnc)
    let abort: Failure | undefined

    try {
      const environment = session.environments[item.clientId]
      if (!environment) throw new Error("Ambiente do cliente não encontrado nesta execução")
      const gateway = await gatewayFor(organizationId, deps)
      const portal = await gateway.openPortal(session.cookies, environment)
      session = { ...session, cookies: portal.cookies }
      await prisma.rubeusSyncRun.update({ where: { id: runId }, data: { sessionEnc: sealSession(session) } })
      const { timeoutMs } = await getIntegrationConfig(organizationId, "RUBEUS")
      const result = await collect({
        organizationId,
        clientId: item.clientId,
        client: portal.client,
        window,
        maxDetails: run.maxDetails,
        retentionDays: settings.retentionDays,
        startedAt,
        timeoutMs,
      }).finally(() => {
        requestCount = portal.client.requestCount
      })
      await prisma.rubeusSyncItem.update({
        where: { id: itemId },
        data: {
          ...result,
          status: result.error ? "FAILED" : "DONE",
          windowFrom: new Date(`${window.from}T00:00:00.000Z`),
          windowTo: new Date(`${window.to}T00:00:00.000Z`),
          requestCount,
          finishedAt: new Date(),
        },
      })
      if (!result.error) {
        await clientHealthService
          .checkSpike(
            organizationId,
            item.clientId,
            { minErrors: settings.spikeMinErrors, factor: settings.spikeFactor },
            now
          )
          .catch((error) =>
            logger.error("Falha ao verificar pico de erros", {
              clientId: item.clientId,
              error: (error as Error).message,
            })
          )
      }
    } catch (error) {
      let failure = failureOf(error)
      if (failure.expired && !session.relogged && settings.credentialId) {
        try {
          const gateway = await gatewayFor(organizationId, deps)
          const { cookies } = await signIn(organizationId, settings.credentialId, gateway)
          await prisma.rubeusSyncRun.update({
            where: { id: runId },
            data: { sessionEnc: sealSession({ ...session, cookies, relogged: true }) },
          })
          await prisma.rubeusSyncItem.update({ where: { id: itemId }, data: { status: "PENDING" } })
          await advance(organizationId, runId, deps)
          return { relogged: true }
        } catch (loginError) {
          failure = { ...failureOf(loginError), abort: true }
        }
      }
      logger.warn("Rotina Rubeus: cliente não concluído", { runId, clientId: item.clientId, error: failure.message })
      await prisma.rubeusSyncItem.update({
        where: { id: itemId },
        data: {
          status: "FAILED",
          error: failure.message,
          errorKind: failure.errorKind,
          requestCount,
          finishedAt: new Date(),
        },
      })
      if (failure.abort || failure.expired) abort = failure
      else if (UPSTREAM_KINDS.includes(failure.errorKind)) {
        const last = await prisma.rubeusSyncItem.findMany({
          where: { runId, status: { in: ["DONE", "FAILED"] } },
          orderBy: { finishedAt: "desc" },
          take: UPSTREAM_STREAK,
          select: { status: true, errorKind: true },
        })
        if (
          last.length === UPSTREAM_STREAK &&
          last.every((i) => i.status === "FAILED" && UPSTREAM_KINDS.includes(i.errorKind as ErrorKind))
        ) {
          abort = { ...failure, message: `A Rubeus falhou em ${UPSTREAM_STREAK} clientes seguidos: ${failure.message}` }
        }
      }
    }

    const finished = await prisma.rubeusSyncItem.findUniqueOrThrow({ where: { id: itemId } })
    // No userId: nobody asked for this call. Counts only, never log content.
    await prisma.apiLog
      .create({
        data: {
          organizationId,
          integration: "RUBEUS",
          url: "rubeus-routine/sync-client",
          httpMethod: "POST",
          error: finished.error,
          duration: Date.now() - startedAt,
          requestSummary: { clientId: item.clientId, from: window.from, to: window.to },
          responseSummary: {
            found: finished.found,
            newLogs: finished.newLogs,
            details: finished.detailsFetched,
            requests: requestCount,
          },
        },
      })
      .catch((error) => logger.warn("Registro da execução Rubeus não gravado", { runId, error: (error as Error).message }))

    if (abort) await finishRun(runId, abort)
    else await advance(organizationId, runId, deps)
    return { status: finished.status }
  },

  /** Unsticks runs whose job died (deploy, crash, lost delivery). */
  async watchdog(deps: RoutineDeps = {}) {
    const now = deps.now?.() ?? new Date()
    const runs = await prisma.rubeusSyncRun.findMany({
      where: { status: "RUNNING" },
      include: { items: { select: { id: true, status: true, attempts: true, startedAt: true } } },
    })
    for (const run of runs) {
      const stale = run.items.filter(
        (i) => i.status === "RUNNING" && now.getTime() - (i.startedAt?.getTime() ?? 0) > STALE_ITEM_MS
      )
      for (const item of stale) {
        await prisma.rubeusSyncItem.updateMany({
          where: { id: item.id, status: "RUNNING" },
          data:
            item.attempts < MAX_ATTEMPTS
              ? { status: "PENDING" }
              : {
                  status: "FAILED",
                  error: "A busca deste cliente não terminou a tempo",
                  errorKind: "timeout",
                  finishedAt: now,
                },
        })
      }
      if (now.getTime() - run.updatedAt.getTime() < IDLE_RUN_MS && !stale.length) continue
      if (run.items.some((i) => i.status === "RUNNING" && !stale.includes(i))) continue
      if (!run.items.length) {
        await finishRun(run.id, { message: "A execução parou antes de listar os clientes", errorKind: "unknown" })
        continue
      }
      const next = await prisma.rubeusSyncItem.findFirst({
        where: { runId: run.id, status: "PENDING" },
        select: { id: true, attempts: true },
      })
      if (next) {
        const bucket = Math.floor(now.getTime() / IDLE_RUN_MS)
        await (deps.enqueueItem ?? defaultEnqueue)(
          run.organizationId,
          run.id,
          next.id,
          `rubeus:${next.id}:${next.attempts}:${bucket}`
        )
      } else {
        await finishRun(run.id)
      }
    }
  },

  /** Minute tick: unstick, then start the organizations whose time has come. */
  async runDue(deps: RoutineDeps = {}) {
    const outcome = await withLock("scheduler:rubeus-routine", 5 * 60_000, async () => {
      const now = deps.now?.() ?? new Date()
      await this.watchdog(deps)
      const due = await prisma.rubeusRoutineSettings.findMany({
        where: { enabled: true, OR: [{ nextRunAt: null }, { nextRunAt: { lte: now } }] },
      })
      let started = 0
      for (const settings of due) {
        const { organizationId, runTime, nextRunAt } = settings
        // A manual run in the way: try again on the next tick instead of skipping the day.
        if (nextRunAt && (await prisma.rubeusSyncRun.count({ where: { organizationId, status: "RUNNING" } }))) continue
        await prisma.rubeusRoutineSettings.update({
          where: { organizationId },
          data: { nextRunAt: nextDailyRun(now, runTime) },
        })
        if (!nextRunAt) continue
        try {
          await this.startRun({ organizationId, trigger: "SCHEDULE" }, deps)
          started++
        } catch (error) {
          logger.warn("Rotina Rubeus não iniciada", { organizationId, error: (error as Error).message })
        }
      }
      return started
    })
    return outcome.skipped ? { started: 0, skipped: "locked" as const } : { started: outcome.value }
  },

  async history(organizationId: string, allowedClientIds: string[], take = 500) {
    const [items, runs] = await Promise.all([
      prisma.rubeusSyncItem.findMany({
        where: { clientId: { in: allowedClientIds }, run: { organizationId } },
        include: { client: { select: { name: true } }, run: { select: { trigger: true, startedAt: true } } },
        orderBy: [{ run: { startedAt: "desc" } }, { client: { name: "asc" } }],
        take,
      }),
      prisma.rubeusSyncRun.findMany({
        where: { organizationId },
        orderBy: { startedAt: "desc" },
        take: 1,
        select: { id: true, status: true, trigger: true, startedAt: true, finishedAt: true, error: true },
      }),
    ])
    return { items, lastRun: runs[0] ?? null }
  },

  clients(organizationId: string, allowedClientIds: string[]) {
    return prisma.client.findMany({
      where: { organizationId, id: { in: allowedClientIds }, deletedAt: null, status: true },
      select: { id: true, name: true, linkCrm: true, rubeusRoutineEnabled: true },
      orderBy: { name: "asc" },
    })
  },

  async setClientEnabled(organizationId: string, clientId: string, enabled: boolean) {
    await prisma.client.updateMany({ where: { id: clientId, organizationId }, data: { rubeusRoutineEnabled: enabled } })
  },

  /** Daily cleanup: drops expired content and encrypts what older versions stored in clear. */
  async purge() {
    const migrated = await rubeusLogStoreService.migrateLegacyDetails()
    const purged = await rubeusLogStoreService.purgeExpired()
    return { migrated, purged }
  },
}
