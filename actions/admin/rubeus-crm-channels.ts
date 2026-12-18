"use server"

import { headers } from "next/headers"
import { comparePassword } from "@/lib/encryption"
import { getClientIp } from "@/lib/client-ip"
import { prisma } from "@/lib/prisma"
import { rateLimit } from "@/lib/rate-limiter"
import { requirePermission } from "@/lib/rbac"
import { createRubeusCrmChannelSchema, revealRubeusCrmTokenSchema, updateRubeusCrmChannelSchema } from "@/schemas/rubeus-crm-channel.schema"
import { auditService } from "@/services/audit.service"
import { rubeusCrmChannelService } from "@/services/rubeus-crm-channel.service"
import type { ListParams } from "@/types/common"

/**
 * Canais/API Rubeus (token + origem of a client's CRM). Every export is a public POST endpoint, so each
 * one guards first. The token is encrypted on the way in and only comes back as a mask — except from
 * `revealRubeusCrmChannelToken`, which asks for the user's own e-mail and password again, is
 * rate-limited, and writes who looked and when. Audit entries never carry the token.
 */

const ENTITY = "RubeusCrmChannel"
const REVEAL_WINDOW_MS = 15 * 60_000
const REVEAL_MAX = 5

const firstIssue = (error: { issues: { message: string }[] }) => error.issues[0]?.message ?? "Dados inválidos"
const clientIp = async () => getClientIp(await headers())
const failure = (e: unknown) => ({ success: false as const, error: (e as Error).message })

export async function getRubeusCrmChannels(clientId: string, params: ListParams) {
  const ctx = await requirePermission("rubeus_crm_channels", "read")
  return rubeusCrmChannelService.list(clientId, params, ctx)
}

export async function getRubeusCrmChannelBranches(clientId: string) {
  const ctx = await requirePermission("rubeus_crm_channels", "read")
  return rubeusCrmChannelService.listBranchOptions(clientId, ctx)
}

export async function getRubeusCrmChannelAccesses(channelId: string, params: ListParams) {
  const ctx = await requirePermission("rubeus_crm_channels", "read")
  return rubeusCrmChannelService.listAccesses(channelId, params, ctx)
}

export async function createRubeusCrmChannel(input: unknown) {
  const ctx = await requirePermission("rubeus_crm_channels", "create")
  const parsed = createRubeusCrmChannelSchema.safeParse(input)
  if (!parsed.success) return { success: false as const, error: firstIssue(parsed.error) }
  try {
    const channel = await rubeusCrmChannelService.create(parsed.data, ctx, await clientIp())
    await auditService.log({
      action: "CREATE",
      entity: ENTITY,
      entityId: channel.id,
      clientId: channel.clientId,
      newData: { clientId: channel.clientId, name: channel.name, origem: channel.origem, branchId: channel.branchId, isActive: channel.isActive, hasToken: true },
    })
    return { success: true as const }
  } catch (e) {
    return failure(e)
  }
}

export async function updateRubeusCrmChannel(id: string, input: unknown) {
  const ctx = await requirePermission("rubeus_crm_channels", "update")
  const parsed = updateRubeusCrmChannelSchema.safeParse(input)
  if (!parsed.success) return { success: false as const, error: firstIssue(parsed.error) }
  try {
    const { view, tokenChanged } = await rubeusCrmChannelService.update(id, parsed.data, ctx, await clientIp())
    await auditService.log({
      action: "UPDATE",
      entity: ENTITY,
      entityId: id,
      clientId: view.clientId,
      newData: { name: view.name, origem: view.origem, branchId: view.branchId, isActive: view.isActive, tokenChanged },
      notify: false,
    })
    return { success: true as const }
  } catch (e) {
    return failure(e)
  }
}

export async function setRubeusCrmChannelActive(id: string, isActive: boolean) {
  const ctx = await requirePermission("rubeus_crm_channels", "update")
  try {
    const channel = await rubeusCrmChannelService.setActive(id, isActive, ctx, await clientIp())
    await auditService.log({
      action: isActive ? "ACTIVATE" : "DEACTIVATE",
      entity: ENTITY,
      entityId: id,
      clientId: channel.clientId,
      newData: { name: channel.name },
      notify: false,
    })
    return { success: true as const }
  } catch (e) {
    return failure(e)
  }
}

export async function deleteRubeusCrmChannel(id: string) {
  const ctx = await requirePermission("rubeus_crm_channels", "delete")
  try {
    const removed = await rubeusCrmChannelService.remove(id, ctx, await clientIp())
    await auditService.log({ action: "DELETE", entity: ENTITY, entityId: id, clientId: removed.clientId, oldData: { name: removed.name, origem: removed.origem } })
    return { success: true as const }
  } catch (e) {
    return failure(e)
  }
}

/**
 * Shows the token once. The caller re-types THEIR OWN e-mail and password (not the one the form was
 * opened with): the e-mail must be the logged user's and the password is checked against the app hash.
 * Wrong attempts count against the same window and are recorded as `REVEAL_DENIED`.
 */
export async function revealRubeusCrmChannelToken(id: string, input: unknown) {
  const ctx = await requirePermission("rubeus_crm_channels", "reveal")
  const parsed = revealRubeusCrmTokenSchema.safeParse(input)
  if (!parsed.success) return { success: false as const, error: firstIssue(parsed.error) }
  if (!(await rateLimit(`rubeus-crm-reveal:${ctx.userId}`, REVEAL_WINDOW_MS, REVEAL_MAX)).allowed) {
    return { success: false as const, error: "Muitas tentativas. Aguarde 15 minutos." }
  }
  const ip = await clientIp()
  try {
    const user = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { email: true, password: true } })
    const emailOk = !!user && user.email.toLowerCase() === parsed.data.email.toLowerCase()
    // Always compare, so a wrong e-mail takes as long as a wrong password.
    const passwordOk = user ? await comparePassword(parsed.data.password, user.password) : false
    if (!emailOk || !passwordOk) {
      await rubeusCrmChannelService.logDeniedReveal(id, ctx, ip)
      return { success: false as const, error: "E-mail ou senha incorretos" }
    }
    const token = await rubeusCrmChannelService.revealToken(id, ctx, ip)
    await auditService.log({ action: "REVEAL_TOKEN", entity: ENTITY, entityId: id, newData: { revealed: true }, notify: false })
    return { success: true as const, token }
  } catch (e) {
    return failure(e)
  }
}
