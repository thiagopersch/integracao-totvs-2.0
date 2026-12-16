"use server"

import { assertClientAllowed } from "@/lib/client-access"
import { hasPermission } from "@/lib/permissions"
import { rateLimit } from "@/lib/rate-limiter"
import { requirePermission } from "@/lib/rbac"
import { routineClientsSchema, routineRunSchema, routineSettingsSchema } from "@/schemas/rubeus-routine.schema"
import { auditService } from "@/services/audit.service"
import { rubeusCredentialService } from "@/services/rubeus-credential.service"
import { RoutineError, rubeusRoutineService } from "@/services/rubeus-routine.service"

/** The daily Rubeus error search. Every export is a public POST endpoint, so each one guards first. */

const ENTITY = "RubeusRoutine"
const RUN_WINDOW_MS = 15 * 60_000
const RUN_MAX = 5

const firstIssue = (error: { issues: { message: string }[] }) => error.issues[0]?.message ?? "Dados inválidos"
const failed = (error: string) => ({ success: false as const, error })

export async function getRubeusRoutine() {
  const ctx = await requirePermission("rubeus_routine", "read")
  const { organizationId, allowedClientIds, permissions } = ctx
  const canPickCredential = hasPermission(permissions, "rubeus_credentials", "use")
  const [settings, accounts, clients, history] = await Promise.all([
    rubeusRoutineService.getSettings(organizationId),
    // Only the caller's own accounts: the routine signs in with one the user could use themselves.
    rubeusCredentialService.listUsable(ctx),
    rubeusRoutineService.clients(organizationId, allowedClientIds),
    rubeusRoutineService.history(organizationId, allowedClientIds),
  ])
  const { lastRun } = history
  return {
    access: {
      update: hasPermission(permissions, "rubeus_routine", "update"),
      execute: hasPermission(permissions, "rubeus_routine", "execute"),
      pickCredential: canPickCredential,
    },
    settings: {
      credentialId: settings.credentialId,
      enabled: settings.enabled,
      runTime: settings.runTime,
      nextRunAt: settings.nextRunAt?.toISOString() ?? null,
      backfillDays: settings.backfillDays,
      maxDetailsPerClient: settings.maxDetailsPerClient,
      retentionDays: settings.retentionDays,
      spikeMinErrors: settings.spikeMinErrors,
      spikeFactor: settings.spikeFactor,
    },
    // Without "use", only the name of the configured account is shown.
    accounts: accounts
      .filter((a) => canPickCredential || a.id === settings.credentialId)
      .map((a) => ({ id: a.id, label: canPickCredential ? `${a.name} (${a.email})` : a.name })),
    clients,
    lastRun: lastRun && {
      status: lastRun.status,
      trigger: lastRun.trigger,
      startedAt: lastRun.startedAt.toISOString(),
      finishedAt: lastRun.finishedAt?.toISOString() ?? null,
      error: lastRun.error,
    },
    history: history.items.map((item) => ({
      id: item.id,
      clientId: item.clientId,
      clientName: item.client.name,
      trigger: item.run.trigger,
      startedAt: item.run.startedAt.toISOString(),
      status: item.status,
      found: item.found,
      newLogs: item.newLogs,
      detailsFetched: item.detailsFetched,
      detailsPending: item.detailsPending,
      requestCount: item.requestCount,
      error: item.error,
    })),
  }
}

export type RubeusRoutineData = Awaited<ReturnType<typeof getRubeusRoutine>>

export async function saveRubeusRoutineSettings(input: unknown) {
  const ctx = await requirePermission("rubeus_routine", "update")
  const parsed = routineSettingsSchema.safeParse(input)
  if (!parsed.success) return failed(firstIssue(parsed.error))
  const current = await rubeusRoutineService.getSettings(ctx.organizationId)
  // Choosing which saved account signs in is using it.
  if (
    parsed.data.credentialId !== current.credentialId &&
    !hasPermission(ctx.permissions, "rubeus_credentials", "use")
  ) {
    return failed("Sem permissão para usar contas Rubeus salvas")
  }
  // The routine signs in unattended with this account, so it must be one the caller owns (not an
  // admin's view of someone else's account, nor an id typed by hand).
  if (parsed.data.credentialId && parsed.data.credentialId !== current.credentialId) {
    try {
      await rubeusCredentialService.assertUsableBy(parsed.data.credentialId, ctx)
    } catch {
      return failed("Conta Rubeus não encontrada ou inativa")
    }
  }
  try {
    await rubeusRoutineService.saveSettings(ctx.organizationId, parsed.data)
  } catch (error) {
    if (error instanceof RoutineError) return failed(error.message)
    throw error
  }
  await auditService.log({ action: "UPDATE", entity: ENTITY, entityId: ctx.organizationId, newData: parsed.data })
  return { success: true as const }
}

export async function setRubeusRoutineClients(input: unknown) {
  const ctx = await requirePermission("rubeus_routine", "update")
  const parsed = routineClientsSchema.safeParse(input)
  if (!parsed.success) return failed(firstIssue(parsed.error))
  const { clientIds, enabled } = parsed.data
  for (const clientId of clientIds) assertClientAllowed(clientId, ctx.allowedClientIds)
  for (const clientId of clientIds) await rubeusRoutineService.setClientEnabled(ctx.organizationId, clientId, enabled)
  await auditService.log({
    action: "UPDATE",
    entity: ENTITY,
    entityId: ctx.organizationId,
    newData: { clientIds, enabled },
  })
  return { success: true as const }
}

export async function runRubeusRoutine(input: unknown) {
  const ctx = await requirePermission("rubeus_routine", "execute")
  const parsed = routineRunSchema.safeParse(input)
  if (!parsed.success) return failed(firstIssue(parsed.error))
  const { clientId, maxDetails } = parsed.data
  if (clientId) assertClientAllowed(clientId, ctx.allowedClientIds)
  // Each run signs in to Rubeus: repeated clicks must not get the account blocked.
  if (!(await rateLimit(`rubeus-routine:${ctx.userId}`, RUN_WINDOW_MS, RUN_MAX)).allowed) {
    return failed("Muitas execuções seguidas. Aguarde 15 minutos.")
  }
  try {
    const { runId } = await rubeusRoutineService.startRun({
      organizationId: ctx.organizationId,
      trigger: "MANUAL",
      createdById: ctx.userId,
      clientIds: clientId ? [clientId] : ctx.allowedClientIds,
      maxDetails,
      ignoreOptOut: !!clientId,
    })
    await auditService.log({
      action: "UPDATE",
      entity: ENTITY,
      entityId: runId,
      newData: { run: true, clientId: clientId ?? "todos", maxDetails },
      notify: false,
    })
    return { success: true as const }
  } catch (error) {
    if (error instanceof RoutineError) return failed(error.message)
    throw error
  }
}
