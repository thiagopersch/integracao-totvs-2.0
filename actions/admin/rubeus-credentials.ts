"use server"

import { rateLimit } from "@/lib/rate-limiter"
import { logAndNotifyFailure } from "@/lib/ps-docs/api-helpers"
import { requirePermission } from "@/lib/rbac"
import { login } from "@/lib/rubeus-account/server/account"
import { RubeusAccountError } from "@/lib/rubeus-account/server/errors"
import { rubeusHttpFor } from "@/lib/rubeus-account/server/route"
import { createRubeusCredentialSchema, updateRubeusCredentialSchema } from "@/schemas/rubeus-credential.schema"
import { auditService } from "@/services/audit.service"
import { rubeusCredentialService, type RubeusCredentialView } from "@/services/rubeus-credential.service"
import type { ListParams } from "@/types/common"

/**
 * Saved Rubeus accounts. Every export is a public POST endpoint, so each one guards first. The
 * password is encrypted on the way in and never comes back out of this file: responses and audit
 * entries carry the e-mail and a `hasPassword` flag only.
 */

const ENTITY = "RubeusCredential"
const LOGIN_WINDOW_MS = 15 * 60_000
const LOGIN_MAX = 5

const auditSnapshot = (credential: RubeusCredentialView) => ({
  name: credential.name,
  email: credential.email,
  isActive: credential.isActive,
  hasPassword: credential.hasPassword,
})

function firstIssue(error: { issues: { message: string }[] }) {
  return error.issues[0]?.message ?? "Dados inválidos"
}

export async function getRubeusCredentials(params: ListParams) {
  const ctx = await requirePermission("rubeus_credentials", "read")
  return rubeusCredentialService.list(params, ctx)
}

/** Accounts the "Usar conta salva" picker offers — empty (not an error) for who may not use them. */
export async function listUsableRubeusCredentials() {
  try {
    const ctx = await requirePermission("rubeus_credentials", "use")
    return await rubeusCredentialService.listUsable(ctx)
  } catch {
    return []
  }
}

export async function createRubeusCredential(input: unknown) {
  const ctx = await requirePermission("rubeus_credentials", "create")
  const parsed = createRubeusCredentialSchema.safeParse(input)
  if (!parsed.success) return { success: false as const, error: firstIssue(parsed.error) }
  try {
    // Saved by this user, so it belongs to them from now on.
    const credential = await rubeusCredentialService.create(parsed.data, ctx)
    await auditService.log({
      action: "CREATE",
      entity: ENTITY,
      entityId: credential.id,
      newData: auditSnapshot(credential),
    })
    return { success: true as const }
  } catch (e) {
    return { success: false as const, error: (e as Error).message }
  }
}

export async function updateRubeusCredential(id: string, input: unknown) {
  const ctx = await requirePermission("rubeus_credentials", "update")
  const parsed = updateRubeusCredentialSchema.safeParse(input)
  if (!parsed.success) return { success: false as const, error: firstIssue(parsed.error) }
  try {
    const credential = await rubeusCredentialService.update(id, parsed.data, ctx)
    await auditService.log({
      action: "UPDATE",
      entity: ENTITY,
      entityId: id,
      newData: { ...auditSnapshot(credential), passwordChanged: !!parsed.data.password },
      notify: false,
    })
    return { success: true as const }
  } catch (e) {
    return { success: false as const, error: (e as Error).message }
  }
}

export async function setRubeusCredentialActive(id: string, isActive: boolean) {
  const ctx = await requirePermission("rubeus_credentials", "update")
  try {
    const credential = await rubeusCredentialService.setActive(id, isActive, ctx)
    await auditService.log({
      action: isActive ? "ACTIVATE" : "DEACTIVATE",
      entity: ENTITY,
      entityId: id,
      newData: { name: credential.name },
      notify: false,
    })
    return { success: true as const }
  } catch (e) {
    return { success: false as const, error: (e as Error).message }
  }
}

export async function deleteRubeusCredential(id: string) {
  const ctx = await requirePermission("rubeus_credentials", "delete")
  try {
    const credential = await rubeusCredentialService.remove(id, ctx)
    await auditService.log({ action: "DELETE", entity: ENTITY, entityId: id, oldData: auditSnapshot(credential) })
    return { success: true as const }
  } catch (e) {
    return { success: false as const, error: (e as Error).message }
  }
}

/**
 * One login with the saved account — nothing else is requested from Rubeus (production). The result
 * is kept on the account (`lastCheckedAt`/`lastError`) and a failure notifies the team.
 */
export async function testRubeusCredential(id: string) {
  const ctx = await requirePermission("rubeus_credentials", "update")
  if (!(await rateLimit(`rubeus-login:${ctx.userId}`, LOGIN_WINDOW_MS, LOGIN_MAX)).allowed) {
    return { success: false as const, error: "Muitas tentativas de login na Rubeus. Aguarde 15 minutos." }
  }
  try {
    // Only the owner signs in with the account: the owner id is mandatory here (never the system mode).
    const credential = await rubeusCredentialService.getForLogin(id, ctx.organizationId, ctx.userId)
    const http = await rubeusHttpFor(ctx.organizationId)
    await login(http, credential)
    await rubeusCredentialService.recordCheck(id, ctx.organizationId, null, ctx.userId)
    await auditService.log({
      action: "TEST_CONNECTION",
      entity: ENTITY,
      entityId: id,
      newData: { ok: true },
      notify: false,
    })
    return { success: true as const }
  } catch (error) {
    const message = error instanceof RubeusAccountError ? error.message : "Não foi possível entrar na Rubeus agora."
    await rubeusCredentialService.recordCheck(id, ctx.organizationId, message, ctx.userId)
    await auditService.log({
      action: "TEST_CONNECTION",
      entity: ENTITY,
      entityId: id,
      newData: { ok: false },
      notify: false,
    })
    // Rate limits are the account's momentary state, not a broken login: no alert for them.
    if (!(error instanceof RubeusAccountError && error.kind === "rate_limited")) {
      await logAndNotifyFailure({
        organizationId: ctx.organizationId,
        userId: ctx.userId,
        integration: "RUBEUS",
        url: "rubeus-account/saved-login",
        method: "POST",
        idPs: "-",
        error: error instanceof RubeusAccountError ? error : new RubeusAccountError("upstream", message),
      })
    }
    return { success: false as const, error: message }
  }
}
