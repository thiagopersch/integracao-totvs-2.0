"use server"

import { logCrmAuditFailure } from "@/lib/rubeus-crm/server/audit-failure";
import { z } from "zod"
import { assertClientAllowed } from "@/lib/client-access"
import { getIntegrationConfig } from "@/lib/integration-config"
import { prisma } from "@/lib/prisma"
import { rateLimit } from "@/lib/rate-limiter"
import { requirePermission } from "@/lib/rbac"
import { buildRequestParams, findCrmRequest, toPostmanCollection } from "@/lib/rubeus-crm/collection"
import { limitJson, maskParams, redactResponse } from "@/lib/rubeus-crm/redact"
import { callInternalRaw, callPublicRaw, crmBaseUrl, openCrmSession, type CrmChannelAuth } from "@/lib/rubeus-crm/server/api"
import { CrmError } from "@/lib/rubeus-crm/server/errors"
import { recordCrmQuery } from "@/lib/rubeus-crm/server/record"
import { rubeusCredentialService } from "@/services/rubeus-credential.service"
import { rubeusCrmChannelService } from "@/services/rubeus-crm-channel.service"

/**
 * "Postman" of the CRM: runs ONE request of the fixed collection (lib/rubeus-crm/collection.ts). The
 * browser sends the request id and its parameters; URL, `origem`, `token` and the Rubeus session are
 * resolved here. The answer comes back redacted (secret-looking keys and the token itself masked) and
 * capped in size. Same pacing as everything else: 1 request at a time per CRM, 1 s apart, cached.
 */

const WINDOW_MS = 60_000
const MAX_PER_WINDOW = 15

const input = z.object({
  clientId: z.string().uuid(),
  channelId: z.string().uuid().nullish(),
  credentialId: z.string().uuid().nullish(),
  requestId: z.string().min(1).max(60),
  params: z.record(z.string(), z.unknown()).default({}),
  confirmHeavy: z.boolean().optional(),
})

export type RunCrmRequestResult =
  | { success: true; status: "ok"; json: string; truncated: boolean; durationMs: number; cached: boolean; httpStatus: number }
  | { success: false; error: string; kind: string; httpStatus?: number }

export async function runCrmRequest(raw: unknown): Promise<RunCrmRequestResult> {
  const ctx = await requirePermission("rubeus_crm", "request")
  const parsed = input.safeParse(raw)
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos", kind: "invalid" }
  const { clientId, channelId: pickedChannel, credentialId, requestId, params: rawParams, confirmHeavy } = parsed.data
  const def = findCrmRequest(requestId)
  if (!def) return { success: false, error: "Requisição desconhecida", kind: "invalid" }
  if (def.heavy && !confirmHeavy) return { success: false, error: "Esta requisição devolve um JSON muito grande. Confirme para executar.", kind: "invalid" }
  if (!(await rateLimit(`rubeus-crm-request:${ctx.userId}`, WINDOW_MS, MAX_PER_WINDOW)).allowed) {
    return { success: false, error: "Muitas requisições em pouco tempo. Aguarde um minuto.", kind: "rate_limited" }
  }

  const startedAt = Date.now()
  let channelId: string | null = pickedChannel ?? null
  let token: string | undefined
  const criteriaBase = { request: def.name }
  try {
    const params = buildRequestParams(def, rawParams)
    assertClientAllowed(clientId, ctx.allowedClientIds)
    const client = await prisma.client.findFirst({ where: { id: clientId, organizationId: ctx.organizationId }, select: { id: true, linkCrm: true } })
    if (!client) throw new CrmError("config", "Cliente não encontrado")
    const baseUrl = crmBaseUrl(client.linkCrm)
    const { timeoutMs } = await getIntegrationConfig(ctx.organizationId, "RUBEUS")
    const ttl = (def.cacheSeconds ?? 60) * 1000
    let data: unknown
    let httpStatus = 200

    if (def.auth === "public") {
      channelId = channelId ?? (await rubeusCrmChannelService.firstActiveId(client.id, ctx))
      if (!channelId) throw new CrmError("config", "Este cliente não tem um canal/API Rubeus ativo.")
      const credentials = await rubeusCrmChannelService.getCredentials(channelId, ctx)
      if (credentials.clientId !== client.id) throw new CrmError("config", "O canal não pertence a este cliente")
      token = credentials.token
      const auth: CrmChannelAuth = { baseUrl, origem: credentials.origem, token, channelId, timeoutMs }
      ;({ data, status: httpStatus } = await callPublicRaw(auth, def.path, params, ttl))
    } else {
      if (!credentialId) throw new CrmError("session", "Selecione a conta Rubeus para esta requisição.")
      const credential = await rubeusCredentialService.getForLogin(credentialId, ctx.organizationId, ctx.userId).catch(() => {
        throw new CrmError("session", "Conta Rubeus não encontrada, inativa ou sem permissão de uso.")
      })
      const session = await openCrmSession({ userId: ctx.userId, clientId: client.id, linkCrm: client.linkCrm, credential, timeoutMs })
      const path = def.path.replace("{id}", String(params.id ?? ""))
      const form = Object.fromEntries(Object.entries(params).filter(([k]) => !def.path.includes(`{${k}}`)).map(([k, v]) => [k, String(v)]))
      ;({ data, status: httpStatus } = await callInternalRaw(session, ctx.userId, path, form, ttl, def.method))
    }

    const { text, truncated } = limitJson(redactResponse(data, token))
    await recordCrmQuery({ ctx, clientId: client.id, channelId, mode: "REQUEST", criteria: { ...criteriaBase, params: maskParams(params) }, startedAt })
    return { success: true, status: "ok", json: text, truncated, durationMs: Date.now() - startedAt, cached: false, httpStatus }
  } catch (e) {
    await recordCrmQuery({ ctx, clientId, channelId, mode: "REQUEST", criteria: criteriaBase, startedAt, error: e }).catch(logCrmAuditFailure)
    if (e instanceof CrmError) return { success: false, error: e.message, kind: e.kind, httpStatus: e.status }
    return { success: false, error: (e as Error).message || "Falha na requisição", kind: "invalid" }
  }
}

/** The collection as a Postman file: variables only (`{{crm_url}}`, `{{origem}}`, `{{token}}`), no secret. */
export async function exportCrmPostmanCollection() {
  await requirePermission("rubeus_crm", "request")
  return JSON.stringify(toPostmanCollection(), null, 2)
}
