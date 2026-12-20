"use server"

import { rateLimit } from "@/lib/rate-limiter"
import { requireAnyPermission, requirePermission } from "@/lib/rbac"
import { testAiRoute } from "@/lib/ai/test-route"
import { aiAssistantSchema, aiAssistantTestSchema } from "@/schemas/ai-assistant.schema"
import { auditService } from "@/services/audit.service"
import { aiSettingsService, needsVerification, type AiAssistantView } from "@/services/ai-settings.service"
import { updateTag } from "@/lib/cache-invalidate"
import type { ListParams } from "@/types/common"

/**
 * The AI assistants (Configurações > Assistente IA). Every export is a public POST endpoint, so each
 * one guards first. Keys are encrypted on the way in and never come back: responses and audit entries
 * carry the provider and model only. A new assistant, or one whose provider/model/key changed, is
 * tested on the server before it is saved — the screen's "Testar" button is only the preview of it.
 */

const ENTITY = "AiAssistantConfig"
const TEST_WINDOW_MS = 5 * 60_000
const TEST_MAX = 15

const snapshot = (row: Pick<AiAssistantView, "provider" | "model" | "isActive" | "timeoutSeconds" | "retryAttempts">) => ({
  provider: row.provider,
  model: row.model,
  isActive: row.isActive,
  timeoutSeconds: row.timeoutSeconds,
  retryAttempts: row.retryAttempts,
})

const firstIssue = (error: { issues: { message: string }[] }) => error.issues[0]?.message ?? "Dados inválidos"
const fail = (error: string) => ({ success: false as const, error })
const invalidate = (organizationId: string) => updateTag(`ai-settings:${organizationId}`)

export async function getAiAssistants(params: ListParams) {
  const { organizationId } = await requirePermission("ai_assistants", "read")
  const [result, providersWithKey] = await Promise.all([
    aiSettingsService.list(params, organizationId),
    aiSettingsService.providersWithKey(organizationId),
  ])
  return { ...result, providersWithKey }
}

/** Tests the route being typed in the form (saved key used when none is typed). */
export async function testAiAssistantDraft(input: unknown) {
  const ctx = await requireAnyPermission([
    ["ai_assistants", "update"],
    ["ai_assistants", "create"],
  ])
  const parsed = aiAssistantTestSchema.safeParse(input)
  if (!parsed.success) return fail(firstIssue(parsed.error))
  if (!(await rateLimit(`ai-test:${ctx.userId}`, TEST_WINDOW_MS, TEST_MAX)).allowed) {
    return fail("Muitos testes seguidos. Aguarde alguns minutos.")
  }
  try {
    const route = await aiSettingsService.routeForTest(parsed.data, ctx.organizationId)
    const result = await testAiRoute(route)
    return result.ok ? { success: true as const } : fail(result.error)
  } catch (e) {
    return fail((e as Error).message)
  }
}

/** Tests the saved assistant (row action) and keeps the outcome on it. */
export async function testAiAssistant(id: string) {
  const ctx = await requirePermission("ai_assistants", "update")
  if (!(await rateLimit(`ai-test:${ctx.userId}`, TEST_WINDOW_MS, TEST_MAX)).allowed) {
    return fail("Muitos testes seguidos. Aguarde alguns minutos.")
  }
  try {
    const row = await aiSettingsService.getRow(id, ctx.organizationId)
    const route = await aiSettingsService.routeForTest({ ...row, id }, ctx.organizationId)
    const result = await testAiRoute(route)
    await aiSettingsService.recordCheck(id, ctx.organizationId, result.ok ? null : result.error)
    await auditService.log({
      action: "TEST_CONNECTION",
      entity: ENTITY,
      entityId: id,
      newData: { ok: result.ok, provider: row.provider, model: row.model },
      notify: false,
    })
    return result.ok ? { success: true as const } : fail(result.error)
  } catch (e) {
    return fail((e as Error).message)
  }
}

export async function createAiAssistant(input: unknown) {
  const ctx = await requirePermission("ai_assistants", "create")
  const parsed = aiAssistantSchema.safeParse(input)
  if (!parsed.success) return fail(firstIssue(parsed.error))
  try {
    // Fails before anything is stored: a new assistant must answer first.
    const route = await aiSettingsService.routeForTest(parsed.data, ctx.organizationId)
    const test = await testAiRoute(route)
    if (!test.ok) return fail(`O teste do assistente falhou: ${test.error}`)
    const row = await aiSettingsService.create(parsed.data, ctx.organizationId)
    await aiSettingsService.recordCheck(row.id, ctx.organizationId, null)
    invalidate(ctx.organizationId)
    await auditService.log({
      action: "CREATE",
      entity: ENTITY,
      entityId: row.id,
      organizationId: ctx.organizationId,
      userId: ctx.userId,
      newData: { ...snapshot(row), apiKeyChanged: !!parsed.data.apiKey },
    })
    return { success: true as const }
  } catch (e) {
    return fail((e as Error).message)
  }
}

export async function updateAiAssistant(id: string, input: unknown) {
  const ctx = await requirePermission("ai_assistants", "update")
  const parsed = aiAssistantSchema.safeParse(input)
  if (!parsed.success) return fail(firstIssue(parsed.error))
  try {
    const existing = await aiSettingsService.getRow(id, ctx.organizationId)
    const verify = needsVerification(existing, parsed.data)
    if (verify) {
      // A different provider/model/key: it has to answer before it replaces the saved one.
      const route = await aiSettingsService.routeForTest({ ...parsed.data, id }, ctx.organizationId)
      const test = await testAiRoute(route)
      if (!test.ok) return fail(`O teste do assistente falhou: ${test.error}`)
    }
    const row = await aiSettingsService.update(id, parsed.data, ctx.organizationId)
    if (verify) await aiSettingsService.recordCheck(id, ctx.organizationId, null)
    invalidate(ctx.organizationId)
    await auditService.log({
      action: "UPDATE",
      entity: ENTITY,
      entityId: id,
      organizationId: ctx.organizationId,
      userId: ctx.userId,
      oldData: snapshot(existing),
      newData: { ...snapshot(row), apiKeyChanged: !!parsed.data.apiKey },
      notify: false,
    })
    return { success: true as const }
  } catch (e) {
    return fail((e as Error).message)
  }
}

export async function setAiAssistantActive(id: string, isActive: boolean) {
  const ctx = await requirePermission("ai_assistants", "update")
  try {
    const row = await aiSettingsService.setActive(id, isActive, ctx.organizationId)
    invalidate(ctx.organizationId)
    await auditService.log({
      action: isActive ? "ACTIVATE" : "DEACTIVATE",
      entity: ENTITY,
      entityId: id,
      organizationId: ctx.organizationId,
      userId: ctx.userId,
      newData: { provider: row.provider, model: row.model },
      notify: false,
    })
    return { success: true as const }
  } catch (e) {
    return fail((e as Error).message)
  }
}

export async function moveAiAssistant(id: string, direction: "up" | "down") {
  const ctx = await requirePermission("ai_assistants", "update")
  if (direction !== "up" && direction !== "down") return fail("Direção inválida")
  try {
    await aiSettingsService.move(id, direction, ctx.organizationId)
    invalidate(ctx.organizationId)
    await auditService.log({
      action: "UPDATE",
      entity: ENTITY,
      entityId: id,
      organizationId: ctx.organizationId,
      userId: ctx.userId,
      newData: { moved: direction },
      notify: false,
    })
    return { success: true as const }
  } catch (e) {
    return fail((e as Error).message)
  }
}

export async function deleteAiAssistant(id: string) {
  const ctx = await requirePermission("ai_assistants", "delete")
  try {
    const row = await aiSettingsService.remove(id, ctx.organizationId)
    invalidate(ctx.organizationId)
    await auditService.log({
      action: "DELETE",
      entity: ENTITY,
      entityId: id,
      organizationId: ctx.organizationId,
      userId: ctx.userId,
      oldData: snapshot(row),
    })
    return { success: true as const }
  } catch (e) {
    return fail((e as Error).message)
  }
}
