"use server"

import { crmLinkFor, loadClientCrm } from "@/lib/rubeus-crm/server/client-links"
import { logCrmAuditFailure } from "@/lib/rubeus-crm/server/audit-failure";
import { z } from "zod"
import { getIntegrationConfig } from "@/lib/integration-config"
import { prisma } from "@/lib/prisma"
import { rateLimit } from "@/lib/rate-limiter"
import { requirePermission } from "@/lib/rbac"
import { assertClientAllowed } from "@/lib/client-access"
import { maskCriteria, type CrmSearchField } from "@/lib/rubeus-crm/mask"
import type { CrmContactDetail, CrmEvent, CrmEventLog, CrmOpportunity, CrmProcess, CrmRegistroDetail } from "@/lib/rubeus-crm/types"
import { crmBaseUrl, getContact, getContactScreen, getEventLog, getRegistroViaPublic, getRegistroViaSession, listEvents, listOpportunities, openCrmSession, searchContacts, type CrmChannelAuth, type SearchResult } from "@/lib/rubeus-crm/server/api"
import { crmCached } from "@/lib/rubeus-crm/server/cache"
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
const SESSION_MAX = 40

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
  const client = await loadClientCrm(input.clientId, ctx)
  const channelId = input.channelId ?? (await rubeusCrmChannelService.firstActiveId(client.id, ctx))
  if (!channelId) throw new CrmError("config", "Este cliente não tem um canal/API Rubeus ativo. Cadastre um em Clientes → Canais/API Rubeus.")
  const credentials = await rubeusCrmChannelService.getCredentials(channelId, ctx)
  if (credentials.clientId !== client.id) throw new CrmError("config", "O canal não pertence a este cliente")
  const { timeoutMs } = await getIntegrationConfig(ctx.organizationId, "RUBEUS")
  const auth: CrmChannelAuth = { baseUrl: crmBaseUrl(await crmLinkFor(client, channelId)), origem: credentials.origem, token: credentials.token, channelId, timeoutMs }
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
    await recordCrmQuery({ ctx, clientId: parsed.data.clientId, channelId, mode: "SEARCH", criteria: maskCriteria(field, parsed.data.term), startedAt, error: e }).catch(logCrmAuditFailure)
    return fail(e)
  }
}

const contactInput = target.extend({
  contactId: z.string().regex(/^\d{1,18}$/, "Contato inválido"),
  credentialId: z.string().uuid().nullish(),
  /** Skips the 30-minute cache and replaces it with a fresh read. */
  revalidate: z.boolean().optional(),
})
const eventsInput = contactInput.extend({ credentialId: z.string().uuid("Selecione a conta Rubeus") })
const eventLogInput = target.extend({
  revalidate: z.boolean().optional(),
  eventId: z.string().regex(/^\d{1,18}$/, "Evento inválido"),
  tipo: z.string().trim().max(200).default(""),
  credentialId: z.string().uuid("Selecione a conta Rubeus"),
})
const registroInput = target.extend({
  revalidate: z.boolean().optional(),
  registroId: z.string().regex(/^\d{1,18}$/, "Registro inválido"),
  credentialId: z.string().uuid().nullish(),
})

/** The session of the user's saved Rubeus account for one client's CRM (login once, kept 10 min in memory). */
async function sessionFor(ctx: RequestContext, clientId: string, credentialId: string, channelId: string | null | undefined) {
  assertClientAllowed(clientId, ctx.allowedClientIds)
  const client = await loadClientCrm(clientId, ctx)
  const linkCrm = await crmLinkFor(client, channelId)
  const host = new URL(crmBaseUrl(linkCrm)).hostname
  const { timeoutMs } = await getIntegrationConfig(ctx.organizationId, "RUBEUS")
  const credential = await rubeusCredentialService.getForLogin(credentialId, ctx.organizationId, ctx.userId).catch(() => {
    throw new CrmError("session", "Conta Rubeus não encontrada, inativa ou sem permissão de uso.")
  })
  // The login is lazy: a cache hit costs the CRM nothing, not even a sign-in.
  return {
    client,
    host,
    openSession: () => openCrmSession({ userId: ctx.userId, clientId: client.id, linkCrm, credential, timeoutMs }),
  }
}

/** Counts one real request to the CRM against the user's session budget (cache hits never get here). */
async function sessionBudget(userId: string) {
  if (!(await rateLimit(`rubeus-crm-session:${userId}`, EVENTS_WINDOW_MS, SESSION_MAX)).allowed) {
    throw new CrmError("rate_limited", "Muitas consultas ao CRM em pouco tempo. Aguarde alguns minutos.")
  }
}

/** Records the consultation only when the CRM was really asked (a cache hit is not a consultation). */
async function readThrough<T>(
  ctx: RequestContext,
  info: { clientId: string; channelId: string | null; mode: "CONTACT" | "EVENTS" | "OPPORTUNITY"; criteria: Record<string, unknown>; count: (v: T) => number },
  parts: Array<string | null | undefined>,
  load: () => Promise<T>,
  revalidate: boolean | undefined
): Promise<T> {
  let fetched = false
  const startedAt = Date.now()
  try {
    const value = await crmCached(
      parts,
      async () => {
        fetched = true
        return load()
      },
      { force: revalidate }
    )
    if (fetched) await recordCrmQuery({ ctx, clientId: info.clientId, channelId: info.channelId, mode: info.mode, criteria: info.criteria, resultCount: info.count(value), startedAt })
    return value
  } catch (e) {
    await recordCrmQuery({ ctx, clientId: info.clientId, channelId: info.channelId, mode: info.mode, criteria: info.criteria, startedAt, error: e }).catch(logCrmAuditFailure)
    throw e
  }
}

export type CrmContactBase = { success: true; contact: CrmContactDetail | null; processes: CrmProcess[] | null; warning?: string } | Failure

/**
 * Step 1 of the contact screen: the contact (every tab of information, custom fields included) and,
 * with a Rubeus account, the processes that account can see — ONE request to the CRM's contact screen.
 * If the session fails, the public API answers and a warning says the permissions were not checked.
 * Kept 30 minutes; `revalidate` replaces it.
 */
export async function getCrmContactBase(input: unknown): Promise<CrmContactBase> {
  const ctx = await requirePermission("rubeus_crm", "search")
  const parsed = contactInput.safeParse(input)
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos", kind: "invalid" }
  const { clientId, contactId, credentialId, revalidate } = parsed.data
  let channelId: string | null = parsed.data.channelId ?? null
  try {
    const info = { clientId, channelId, mode: "CONTACT" as const, criteria: { contactId }, count: () => 1 }
    if (credentialId) {
      const { openSession, host } = await sessionFor(ctx, clientId, credentialId, parsed.data.channelId)
      try {
        const screen = await readThrough(ctx, { ...info, criteria: { contactId, via: "session" } }, ["screen", ctx.organizationId, credentialId, clientId, host, contactId], async () => {
          await sessionBudget(ctx.userId)
          return getContactScreen(await openSession(), ctx.userId, contactId)
        }, revalidate)
        return { success: true, contact: screen.contact, processes: screen.processes }
      } catch (e) {
        if (!(e instanceof CrmError) || e.kind === "config" || e.kind === "invalid" || e.kind === "rate_limited") throw e
        // fall through to the public API
        const resolved = await resolveChannel(parsed.data, ctx)
        channelId = resolved.channelId
        const contact = await readThrough(ctx, { ...info, channelId, criteria: { contactId, via: "public" } }, ["contact", ctx.organizationId, channelId, contactId], () => getContact(resolved.auth, contactId), revalidate)
        return { success: true, contact, processes: null, warning: `${e.message} Mostrando os dados básicos da API pública (permissões por processo não verificadas).` }
      }
    }
    const resolved = await resolveChannel(parsed.data, ctx)
    channelId = resolved.channelId
    const contact = await readThrough(ctx, { ...info, channelId, criteria: { contactId, via: "public" } }, ["contact", ctx.organizationId, channelId, contactId], () => getContact(resolved.auth, contactId), revalidate)
    return { success: true, contact, processes: null }
  } catch (e) {
    return fail(e)
  }
}

/** Step 2: the contact's registros (public API: the CRM's contact screen carries none). Kept 30 minutes. */
export async function getCrmOpportunities(input: unknown): Promise<{ success: true; opportunities: CrmOpportunity[] } | Failure> {
  const ctx = await requirePermission("rubeus_crm", "search")
  const parsed = contactInput.safeParse(input)
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos", kind: "invalid" }
  const { contactId, revalidate } = parsed.data
  try {
    const resolved = await resolveChannel(parsed.data, ctx)
    const opportunities = await readThrough(
      ctx,
      { clientId: resolved.client.id, channelId: resolved.channelId, mode: "OPPORTUNITY", criteria: { contactId, list: true }, count: (v: CrmOpportunity[]) => v.length },
      ["opps", ctx.organizationId, resolved.channelId, contactId],
      () => listOpportunities(resolved.auth, contactId),
      revalidate
    )
    return { success: true, opportunities }
  } catch (e) {
    return fail(e)
  }
}

/** What the CRM received and answered for one event (session only). Kept 30 minutes. */
export async function getCrmEventLog(input: unknown): Promise<{ success: true; log: CrmEventLog } | Failure> {
  const ctx = await requirePermission("rubeus_crm", "search")
  const parsed = eventLogInput.safeParse(input)
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos", kind: "invalid" }
  const { clientId, eventId, tipo, credentialId, revalidate } = parsed.data
  try {
    const { openSession, host } = await sessionFor(ctx, clientId, credentialId, parsed.data.channelId)
    const log = await readThrough(
      ctx,
      { clientId, channelId: parsed.data.channelId ?? null, mode: "EVENTS", criteria: { eventId }, count: () => 1 },
      ["event-log", ctx.organizationId, credentialId, clientId, host, eventId],
      async () => {
        await sessionBudget(ctx.userId)
        return getEventLog(await openSession(), ctx.userId, eventId, tipo)
      },
      revalidate
    )
    return { success: true, log }
  } catch (e) {
    return fail(e)
  }
}

/** Every field of one registro (opportunity): session `Oportunidade/dados` with an account, else public `Registro/dados`. Kept 30 minutes. */
export async function getCrmRegistro(input: unknown): Promise<{ success: true; registro: CrmRegistroDetail } | Failure> {
  const ctx = await requirePermission("rubeus_crm", "search")
  const parsed = registroInput.safeParse(input)
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos", kind: "invalid" }
  const { clientId, registroId, credentialId, revalidate } = parsed.data
  try {
    let registro: CrmRegistroDetail
    if (credentialId) {
      const { openSession, host } = await sessionFor(ctx, clientId, credentialId, parsed.data.channelId)
      registro = await readThrough(
        ctx,
        { clientId, channelId: parsed.data.channelId ?? null, mode: "OPPORTUNITY", criteria: { registroId }, count: () => 1 },
        ["registro", ctx.organizationId, credentialId, clientId, host, registroId],
        async () => {
          await sessionBudget(ctx.userId)
          return getRegistroViaSession(await openSession(), ctx.userId, registroId)
        },
        revalidate
      )
    } else {
      const resolved = await resolveChannel(parsed.data, ctx)
      registro = await readThrough(
        ctx,
        { clientId, channelId: resolved.channelId, mode: "OPPORTUNITY", criteria: { registroId }, count: () => 1 },
        ["registro-public", ctx.organizationId, resolved.channelId, registroId],
        () => getRegistroViaPublic(resolved.auth, registroId),
        revalidate
      )
    }
    return { success: true, registro }
  } catch (e) {
    return fail(e)
  }
}

/**
 * Events of one contact, oldest first by `momento`. The CRM's public API has no such list, so this one
 * signs in (once, session kept 10 minutes in memory only) with the user's own saved Rubeus account and
 * makes ONE request to the CRM's `Pessoa/listarEventos`. Kept 30 minutes.
 */
export async function listCrmContactEvents(input: unknown): Promise<{ success: true; events: CrmEvent[] } | Failure> {
  const ctx = await requirePermission("rubeus_crm", "search")
  const parsed = eventsInput.safeParse(input)
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos", kind: "invalid" }
  const { clientId, contactId, credentialId, revalidate } = parsed.data
  try {
    const { openSession, host } = await sessionFor(ctx, clientId, credentialId, parsed.data.channelId)
    const events = await readThrough(
      ctx,
      { clientId, channelId: parsed.data.channelId ?? null, mode: "EVENTS", criteria: { contactId }, count: (v: CrmEvent[]) => v.length },
      ["events", ctx.organizationId, credentialId, clientId, host, contactId],
      async () => {
        await sessionBudget(ctx.userId)
        return listEvents(await openSession(), ctx.userId, contactId)
      },
      revalidate
    )
    return { success: true, events }
  } catch (e) {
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
    branchId: c.branchId,
    crmId: c.crmId,
    channelName: c.name,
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
      select: { id: true, userName: true, mode: true, criteria: true, resultCount: true, success: true, errorKind: true, durationMs: true, createdAt: true, client: { select: { id: true, name: true, linkCrm: true } }, channel: { select: { crm: { select: { link: true } } } } },
    }),
    prisma.rubeusCrmSearch.count({ where }),
  ])
  return { data: rows, meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } }
}
