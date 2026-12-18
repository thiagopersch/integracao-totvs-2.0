"use server"

import { z } from "zod"
import { getIntegrationConfig } from "@/lib/integration-config"
import { prisma } from "@/lib/prisma"
import { rateLimit } from "@/lib/rate-limiter"
import { requirePermission } from "@/lib/rbac"
import { assertClientAllowed } from "@/lib/client-access"
import { maskCriteria, type CrmSearchField } from "@/lib/rubeus-crm/mask"
import type { CrmContactDetail, CrmEvent, CrmEventLog, CrmOpportunity, CrmProcess, CrmRegistroDetail } from "@/lib/rubeus-crm/types"
import { crmBaseUrl, getContact, getContactScreen, getEventLog, getRegistroViaPublic, getRegistroViaSession, listEvents, listOpportunities, openCrmSession, searchContacts, type CrmChannelAuth, type SearchResult } from "@/lib/rubeus-crm/server/api"
import { CrmError } from "@/lib/rubeus-crm/server/errors"
import { recordCrmQuery } from "@/lib/rubeus-crm/server/record"
import { safeOrderBy } from "@/lib/sort"
import type { RequestContext } from "@/lib/tenant"
import { rubeusCredentialService } from "@/services/rubeus-credential.service"
import { rubeusCrmChannelService } from "@/services/rubeus-crm-channel.service"
import type { ListParams } from "@/types/common"
import type { Prisma } from "@/generated/prisma/client"

/**
 * Consultations of a client's Rubeus CRM. Each export guards first, resolves the channel (token and
 * origem) on the server, goes through the gateway (one request at a time per CRM, 1 s apart, cached,
 * never retried) and records the consultation. Nothing here returns a token or a cookie.
 */

const SEARCH_WINDOW_MS = 60_000
const SEARCH_MAX = 20
const EVENTS_WINDOW_MS = 15 * 60_000
const EVENTS_MAX = 15

type Failure = { success: false; error: string; kind: string }
const fail = (e: unknown): Failure =>
  e instanceof CrmError
    ? { success: false, error: e.message, kind: e.kind }
    : { success: false, error: (e as Error).message ?? "Falha na consulta", kind: "invalid" }

const target = z.object({ clientId: z.string().uuid(), channelId: z.string().uuid().nullish() })
const searchInput = target.extend({
  field: z.enum(["nome", "nomeSocial", "email", "cpf", "cnpj", "telefone"]),
  term: z.string().trim().min(1).max(200),
})

async function resolveChannel(input: z.infer<typeof target>, ctx: RequestContext) {
  assertClientAllowed(input.clientId, ctx.allowedClientIds)
  const client = await prisma.client.findFirst({ where: { id: input.clientId, organizationId: ctx.organizationId }, select: { id: true, name: true, linkCrm: true } })
  if (!client) throw new CrmError("config", "Cliente não encontrado")
  const channelId = input.channelId ?? (await rubeusCrmChannelService.firstActiveId(client.id, ctx))
  if (!channelId) throw new CrmError("config", "Este cliente não tem um canal/API Rubeus ativo. Cadastre um em Clientes → Canais/API Rubeus.")
  const credentials = await rubeusCrmChannelService.getCredentials(channelId, ctx)
  if (credentials.clientId !== client.id) throw new CrmError("config", "O canal não pertence a este cliente")
  const { timeoutMs } = await getIntegrationConfig(ctx.organizationId, "RUBEUS")
  const auth: CrmChannelAuth = { baseUrl: crmBaseUrl(client.linkCrm), origem: credentials.origem, token: credentials.token, channelId, timeoutMs }
  return { client, channelId, auth, timeoutMs }
}

export async function searchCrmContacts(input: unknown): Promise<({ success: true } & SearchResult) | Failure> {
  const ctx = await requirePermission("rubeus_crm", "search")
  const parsed = searchInput.safeParse(input)
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos", kind: "invalid" }
  const startedAt = Date.now()
  if (!(await rateLimit(`rubeus-crm-search:${ctx.userId}`, SEARCH_WINDOW_MS, SEARCH_MAX)).allowed) {
    return { success: false, error: "Muitas buscas em pouco tempo. Aguarde um minuto.", kind: "rate_limited" }
  }
  const field = parsed.data.field as CrmSearchField
  let channelId: string | null = parsed.data.channelId ?? null
  try {
    const resolved = await resolveChannel(parsed.data, ctx)
    channelId = resolved.channelId
    const result = await searchContacts(resolved.auth, field, parsed.data.term)
    await recordCrmQuery({ ctx, clientId: resolved.client.id, channelId, mode: "SEARCH", criteria: maskCriteria(field, parsed.data.term), resultCount: result.total, startedAt })
    return { success: true, ...result }
  } catch (e) {
    await recordCrmQuery({ ctx, clientId: parsed.data.clientId, channelId, mode: "SEARCH", criteria: maskCriteria(field, parsed.data.term), startedAt, error: e }).catch(() => undefined)
    return fail(e)
  }
}

const contactInput = target.extend({
  contactId: z.string().regex(/^\d{1,18}$/, "Contato inválido"),
  credentialId: z.string().uuid().nullish(),
})
const eventsInput = contactInput.extend({ credentialId: z.string().uuid("Selecione a conta Rubeus") })
const eventLogInput = target.extend({
  eventId: z.string().regex(/^\d{1,18}$/, "Evento inválido"),
  tipo: z.string().trim().max(200).default(""),
  credentialId: z.string().uuid("Selecione a conta Rubeus"),
})
const registroInput = target.extend({
  registroId: z.string().regex(/^\d{1,18}$/, "Registro inválido"),
  credentialId: z.string().uuid().nullish(),
})

/** The session of the user's saved Rubeus account for one client's CRM (login once, kept 10 min in memory). */
async function sessionFor(ctx: RequestContext, clientId: string, credentialId: string) {
  assertClientAllowed(clientId, ctx.allowedClientIds)
  const client = await prisma.client.findFirst({ where: { id: clientId, organizationId: ctx.organizationId }, select: { id: true, linkCrm: true } })
  if (!client) throw new CrmError("config", "Cliente não encontrado")
  crmBaseUrl(client.linkCrm)
  const { timeoutMs } = await getIntegrationConfig(ctx.organizationId, "RUBEUS")
  const credential = await rubeusCredentialService.getForLogin(credentialId, ctx.organizationId, ctx.userId).catch(() => {
    throw new CrmError("session", "Conta Rubeus não encontrada, inativa ou sem permissão de uso.")
  })
  return { client, session: await openCrmSession({ userId: ctx.userId, clientId: client.id, linkCrm: client.linkCrm, credential, timeoutMs }) }
}

export type CrmContactResult =
  | { success: true; contact: CrmContactDetail | null; opportunities: CrmOpportunity[]; processes: CrmProcess[] | null; warning?: string }
  | Failure

/**
 * Contact, opportunities and (with a Rubeus account) the processes that account can see.
 * With an account: ONE request to the CRM's contact screen; if the session fails, the public API
 * answers (two requests) and a warning says the permissions could not be checked. Without an account: public only.
 */
export async function getCrmContact(input: unknown): Promise<CrmContactResult> {
  const ctx = await requirePermission("rubeus_crm", "search")
  const parsed = contactInput.safeParse(input)
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos", kind: "invalid" }
  const { clientId, contactId, credentialId } = parsed.data
  if (credentialId && !(await rateLimit(`rubeus-crm-events:${ctx.userId}`, EVENTS_WINDOW_MS, EVENTS_MAX)).allowed) {
    return { success: false, error: "Muitas consultas completas em pouco tempo. Aguarde alguns minutos.", kind: "rate_limited" }
  }
  const startedAt = Date.now()
  let channelId: string | null = parsed.data.channelId ?? null
  try {
    let warning: string | undefined
    let screen: Awaited<ReturnType<typeof getContactScreen>> | null = null
    if (credentialId) {
      try {
        const { session } = await sessionFor(ctx, clientId, credentialId)
        screen = await getContactScreen(session, ctx.userId, contactId)
      } catch (e) {
        if (!(e instanceof CrmError) || e.kind === "config" || e.kind === "invalid") throw e
        warning = `${e.message} Mostrando os dados básicos da API pública (permissões por processo não verificadas).`
      }
    }
    // The contact screen carries no opportunities: the registros always come from the public API.
    const resolved = await resolveChannel(parsed.data, ctx)
    channelId = resolved.channelId
    const contact = screen ? screen.contact : await getContact(resolved.auth, contactId)
    const opportunities = await listOpportunities(resolved.auth, contactId)
    await recordCrmQuery({ ctx, clientId: resolved.client.id, channelId, mode: "CONTACT", criteria: { contactId, via: screen ? "session+public" : "public" }, resultCount: opportunities.length, startedAt })
    return { success: true, contact, opportunities, processes: screen ? screen.processes : null, ...(warning ? { warning } : {}) }
  } catch (e) {
    await recordCrmQuery({ ctx, clientId, channelId, mode: "CONTACT", criteria: { contactId }, startedAt, error: e }).catch(() => undefined)
    return fail(e)
  }
}

/** What the CRM received and answered for one event (session only; one request per click). */
export async function getCrmEventLog(input: unknown): Promise<{ success: true; log: CrmEventLog } | Failure> {
  const ctx = await requirePermission("rubeus_crm", "search")
  const parsed = eventLogInput.safeParse(input)
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos", kind: "invalid" }
  const { clientId, eventId, tipo, credentialId } = parsed.data
  if (!(await rateLimit(`rubeus-crm-registro:${ctx.userId}`, SEARCH_WINDOW_MS, SEARCH_MAX)).allowed) {
    return { success: false, error: "Muitas consultas em pouco tempo. Aguarde um minuto.", kind: "rate_limited" }
  }
  const startedAt = Date.now()
  try {
    const { session } = await sessionFor(ctx, clientId, credentialId)
    const log = await getEventLog(session, ctx.userId, eventId, tipo)
    await recordCrmQuery({ ctx, clientId, channelId: parsed.data.channelId ?? null, mode: "EVENTS", criteria: { eventId }, resultCount: 1, startedAt })
    return { success: true, log }
  } catch (e) {
    await recordCrmQuery({ ctx, clientId, channelId: parsed.data.channelId ?? null, mode: "EVENTS", criteria: { eventId }, startedAt, error: e }).catch(() => undefined)
    return fail(e)
  }
}

/** Every field of one registro (opportunity): session `Oportunidade/dados` when an account is given, else public `Registro/dados`. */
export async function getCrmRegistro(input: unknown): Promise<{ success: true; registro: CrmRegistroDetail } | Failure> {
  const ctx = await requirePermission("rubeus_crm", "search")
  const parsed = registroInput.safeParse(input)
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos", kind: "invalid" }
  const { clientId, registroId, credentialId } = parsed.data
  if (!(await rateLimit(`rubeus-crm-registro:${ctx.userId}`, SEARCH_WINDOW_MS, SEARCH_MAX)).allowed) {
    return { success: false, error: "Muitas consultas em pouco tempo. Aguarde um minuto.", kind: "rate_limited" }
  }
  const startedAt = Date.now()
  let channelId: string | null = parsed.data.channelId ?? null
  try {
    let registro: CrmRegistroDetail
    if (credentialId) {
      const { session } = await sessionFor(ctx, clientId, credentialId)
      registro = await getRegistroViaSession(session, ctx.userId, registroId)
    } else {
      const resolved = await resolveChannel(parsed.data, ctx)
      channelId = resolved.channelId
      registro = await getRegistroViaPublic(resolved.auth, registroId)
    }
    await recordCrmQuery({ ctx, clientId, channelId, mode: "OPPORTUNITY", criteria: { registroId }, resultCount: 1, startedAt })
    return { success: true, registro }
  } catch (e) {
    await recordCrmQuery({ ctx, clientId, channelId, mode: "OPPORTUNITY", criteria: { registroId }, startedAt, error: e }).catch(() => undefined)
    return fail(e)
  }
}

/**
 * Events of one contact, oldest first by `momento`. The CRM's public API has no such list, so this one
 * signs in (once, session kept 10 minutes in memory only) with the user's own saved Rubeus account and
 * makes ONE request to the CRM's `Pessoa/listarEventos`.
 */
export async function listCrmContactEvents(input: unknown): Promise<{ success: true; events: CrmEvent[] } | Failure> {
  const ctx = await requirePermission("rubeus_crm", "search")
  const parsed = eventsInput.safeParse(input)
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos", kind: "invalid" }
  if (!(await rateLimit(`rubeus-crm-events:${ctx.userId}`, EVENTS_WINDOW_MS, EVENTS_MAX)).allowed) {
    return { success: false, error: "Muitas consultas de eventos. Aguarde alguns minutos.", kind: "rate_limited" }
  }
  const startedAt = Date.now()
  try {
    assertClientAllowed(parsed.data.clientId, ctx.allowedClientIds)
    const client = await prisma.client.findFirst({ where: { id: parsed.data.clientId, organizationId: ctx.organizationId }, select: { id: true, linkCrm: true } })
    if (!client) throw new CrmError("config", "Cliente não encontrado")
    crmBaseUrl(client.linkCrm)
    const { timeoutMs } = await getIntegrationConfig(ctx.organizationId, "RUBEUS")
    // Only the owner (or a user the account was released to) signs in with it; the password goes straight into the login.
    const credential = await rubeusCredentialService.getForLogin(parsed.data.credentialId, ctx.organizationId, ctx.userId).catch(() => {
      throw new CrmError("session", "Conta Rubeus não encontrada, inativa ou sem permissão de uso.")
    })
    const session = await openCrmSession({ userId: ctx.userId, clientId: client.id, linkCrm: client.linkCrm, credential, timeoutMs })
    const events = await listEvents(session, ctx.userId, parsed.data.contactId)
    await recordCrmQuery({ ctx, clientId: client.id, channelId: parsed.data.channelId ?? null, mode: "EVENTS", criteria: { contactId: parsed.data.contactId }, resultCount: events.length, startedAt })
    return { success: true, events }
  } catch (e) {
    await recordCrmQuery({ ctx, clientId: parsed.data.clientId, channelId: parsed.data.channelId ?? null, mode: "EVENTS", criteria: { contactId: parsed.data.contactId }, startedAt, error: e }).catch(() => undefined)
    return fail(e)
  }
}

/** Active channels (no token) and the client's CRM link, for the screens' pickers. */
export async function listCrmTargets() {
  const ctx = await requirePermission("rubeus_crm", "search")
  const channels = await rubeusCrmChannelService.listUsable(ctx)
  return channels.map((c) => ({
    channelId: c.id,
    clientId: c.clientId,
    clientName: c.client.name,
    clientColor: c.client.color,
    channelName: c.branch ? `${c.branch.name} — ${c.name}` : c.name,
    origem: c.origem,
  }))
}

const HISTORY_SORT = new Set(["createdAt", "userName", "mode", "resultCount", "durationMs", "success"])

/** Search history of the clients the user can see (admin included — no exception). */
export async function listCrmSearchHistory(params: ListParams) {
  const ctx = await requirePermission("rubeus_crm", "history")
  const page = params.page || 1
  const pageSize = params.pageSize || 10
  const filters = params.filters ?? {}
  const where: Prisma.RubeusCrmSearchWhereInput = {
    organizationId: ctx.organizationId,
    clientId: typeof filters.clientId === "string" && ctx.allowedClientIds.includes(filters.clientId) ? filters.clientId : { in: ctx.allowedClientIds },
    ...(typeof filters.mode === "string" && filters.mode ? { mode: filters.mode as "SEARCH" } : {}),
    ...(filters.status === "ok" ? { success: true } : filters.status === "error" ? { success: false } : {}),
    ...(params.search ? { userName: { contains: params.search, mode: "insensitive" } } : {}),
  }
  const orderBy = params.sort && HISTORY_SORT.has(params.sort.field) ? safeOrderBy(params.sort) : { createdAt: "desc" as const }
  const [rows, total] = await Promise.all([
    prisma.rubeusCrmSearch.findMany({
      where,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: { id: true, userName: true, mode: true, criteria: true, resultCount: true, success: true, errorKind: true, durationMs: true, createdAt: true, client: { select: { id: true, name: true, linkCrm: true } } },
    }),
    prisma.rubeusCrmSearch.count({ where }),
  ])
  return { data: rows, meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } }
}
