import { createHash } from "node:crypto"
import { CookieJar } from "@/lib/rubeus-account/server/cookie-jar"
import { RubeusAccountError } from "@/lib/rubeus-account/server/errors"
import { isAllowedRubeusUrl, createRubeusHttp, type RubeusHttp, type Send } from "@/lib/rubeus-account/server/http"
import { crmHost, findEnvironment } from "@/lib/rubeus-account/server/match"
import { listEnvironments, login, openCrm } from "@/lib/rubeus-account/server/account"
import { normalizeContactDetail, normalizeContactScreen, normalizeContacts, normalizeEventLog, normalizeEvents, normalizeOpportunities, normalizeRegistro, unwrapDados, type CrmContactScreen } from "@/lib/rubeus-crm/normalize"
import type { CrmContact, CrmContactDetail, CrmEvent, CrmEventLog, CrmOpportunity, CrmRegistroDetail } from "@/lib/rubeus-crm/types"
import type { CrmSearchField } from "@/lib/rubeus-crm/mask"
import { CrmError } from "./errors"
import { cached, scheduleForHost } from "./gateway"

/**
 * Talks to a client's Rubeus CRM. Two doors, both through the gateway (one request at a time per host,
 * 1 s apart, identical requests cached, never retried):
 * - PUBLIC API (`{crm}/api/<Controller>/<action>`, JSON with the channel's `origem` + `token`):
 *   contact search, contact data, opportunities.
 * - SESSION (the CRM's own endpoints, form-encoded, browser cookies): the events list, which the
 *   public API does not offer. The Rubeus account password is used for one login and never kept.
 */

export const SEARCH_TTL_MS = 60_000
/** Raw answers are not kept (the normalized result is, 30 min, in `cache.ts`); only concurrent twins share one call. */
export const DETAIL_TTL_MS = 0
export interface CrmRawResponse {
  data: unknown
  status: number
}

export const MAX_RESULTS = 100
export const MIN_TERM_LENGTH = 3

export interface CrmChannelAuth {
  /** `https://<crm host>` */
  baseUrl: string
  origem: number
  token: string
  /** Cache scope; never the token. */
  channelId: string
  timeoutMs: number
  send?: Send
}

/** `https://host` of a client's CRM link, only when it is a Rubeus CRM host. */
export function crmBaseUrl(linkCrm: string | null | undefined): string {
  const host = crmHost(linkCrm)
  const url = host ? `https://${host}` : ""
  if (!url || !isAllowedRubeusUrl(url)) {
    throw new CrmError("config", "O link do CRM deste cliente não é um endereço da Rubeus (cadastre algo como https://cliente.apprubeus.com.br).")
  }
  return url
}

const hash = (value: unknown) => createHash("sha1").update(JSON.stringify(value)).digest("hex").slice(0, 16)
const digits = (v: string) => v.replace(/\D/g, "")

function mapHttpFailure(status: number): CrmError | null {
  if (status === 401 || status === 403) return new CrmError("credentials", "O CRM recusou o token/origem deste canal. Confira o canal cadastrado.", status)
  if (status === 429) return new CrmError("rate_limited", "O CRM pediu para reduzir o ritmo (HTTP 429). Aguarde alguns minutos.", status)
  if (status >= 500) return new CrmError("upstream", `O CRM respondeu com erro (HTTP ${status}).`, status)
  if (status < 200 || status >= 300) return new CrmError("upstream", `O CRM respondeu HTTP ${status}.`, status)
  return null
}

function wrap(error: unknown): never {
  if (error instanceof CrmError) throw error
  if (error instanceof RubeusAccountError) {
    const kind = error.kind === "credentials" || error.kind === "two_factor" ? "session" : error.kind === "rate_limited" ? "rate_limited" : "upstream"
    throw new CrmError(kind, error.message)
  }
  throw new CrmError("upstream", "Falha de comunicação com o CRM.")
}

/** POST to `{crm}/api/<path>` with the channel's `origem` and `token`; returns the parsed body. */
export async function callPublic(auth: CrmChannelAuth, path: string, params: Record<string, unknown>, ttlMs = SEARCH_TTL_MS): Promise<unknown> {
  return (await callPublicRaw(auth, path, params, ttlMs)).data
}

/** Same as `callPublic`, plus the HTTP status the CRM answered with (kept in the cache entry too). */
export async function callPublicRaw(auth: CrmChannelAuth, path: string, params: Record<string, unknown>, ttlMs = SEARCH_TTL_MS): Promise<CrmRawResponse> {
  const host = new URL(auth.baseUrl).hostname
  const key = `pub:${auth.channelId}:${path}:${hash(params)}`
  return cached(key, ttlMs, () =>
    scheduleForHost(host, async () => {
      const http = createRubeusHttp(new CookieJar([]), { timeoutMs: auth.timeoutMs, send: auth.send })
      try {
        const res = await http.request(`crm ${path}`, {
          method: "POST",
          url: `${auth.baseUrl}/api/${path}`,
          headers: { Origin: auth.baseUrl },
          json: { ...params, origem: auth.origem, token: auth.token },
        })
        const failure = mapHttpFailure(res.status)
        if (failure) throw failure
        const body = res.data as { success?: unknown; resultado?: { success?: unknown }; erro?: unknown; mensagem?: unknown } | null
        const success = body?.success ?? body?.resultado?.success
        if (success === false) {
          const reason = typeof body?.mensagem === "string" ? body.mensagem : null
          throw new CrmError("credentials", reason ? `O CRM recusou a consulta: ${reason}` : "O CRM recusou a consulta (confira origem e token do canal).")
        }
        return { data: res.data, status: res.status }
      } catch (error) {
        return wrap(error)
      }
    })
  )
}

/** What `Contato/dadosPessoas` takes for each kind of search. */
export function searchParams(field: CrmSearchField, term: string): Record<string, unknown> {
  const value = term.trim()
  switch (field) {
    case "email":
      return { email: value }
    case "telefone":
      return { telefone: digits(value) }
    case "cpf":
      return { cpf: digits(value) }
    case "cnpj":
      return { cnpj: digits(value), naturezaJuridica: 2 }
    default:
      // "Nome social" is not a filter of the public API: the name is searched and the result narrowed locally.
      return { nome: value }
  }
}

export function validateTerm(field: CrmSearchField, term: string): string | null {
  const value = term.trim()
  if (field === "cpf" && digits(value).length !== 11) return "Informe um CPF com 11 dígitos."
  if (field === "cnpj" && digits(value).length !== 14) return "Informe um CNPJ com 14 dígitos."
  if (field === "telefone" && digits(value).length < 8) return "Informe o telefone com DDD (mín. 8 dígitos)."
  if (field === "email" && !/^[^@\s]+@[^@\s]+$/.test(value)) return "Informe um e-mail válido (ex.: nome@dominio.com)."
  if ((field === "nome" || field === "nomeSocial") && value.length < MIN_TERM_LENGTH) return `Digite ao menos ${MIN_TERM_LENGTH} letras para buscar por nome.`
  return null
}

const norm = (v: string | null) => (v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()

export interface SearchResult {
  contacts: CrmContact[]
  total: number
  truncated: boolean
  /** Nome social is matched on our side, over what the name search returned. */
  localNarrowing: boolean
}

export async function searchContacts(auth: CrmChannelAuth, field: CrmSearchField, term: string): Promise<SearchResult> {
  const invalid = validateTerm(field, term)
  if (invalid) throw new CrmError("invalid", invalid)
  const body = await callPublic(auth, "Contato/dadosPessoas", {
    ...searchParams(field, term),
    camposRetorno: ["id", "nome", "nomeSocial", "codigo", "cpf", "datanascimento", "emails", "telefones", "origemNome", "mesclada"],
  })
  let contacts = normalizeContacts(body)
  const localNarrowing = field === "nomeSocial"
  if (localNarrowing) {
    const wanted = norm(term.trim())
    contacts = contacts.filter((c) => norm(c.nomeSocial).includes(wanted))
  }
  return { contacts: contacts.slice(0, MAX_RESULTS), total: contacts.length, truncated: contacts.length > MAX_RESULTS, localNarrowing }
}

export async function getContact(auth: CrmChannelAuth, id: string): Promise<CrmContactDetail | null> {
  if (!/^\d+$/.test(id)) throw new CrmError("invalid", "Identificador de contato inválido.")
  return normalizeContactDetail(await callPublic(auth, "Contato/dadosPessoa", { id: Number(id) }, DETAIL_TTL_MS))
}

export async function listOpportunities(auth: CrmChannelAuth, id: string): Promise<CrmOpportunity[]> {
  if (!/^\d+$/.test(id)) throw new CrmError("invalid", "Identificador de contato inválido.")
  return normalizeOpportunities(await callPublic(auth, "Contato/listarOportunidades", { id: Number(id) }, DETAIL_TTL_MS))
}

/* ------------------------------ session (CRM's own endpoints) ------------------------------ */

const SESSION_TTL_MS = 10 * 60_000
const MAX_SESSIONS = 50
interface CrmSession {
  http: RubeusHttp
  crmOrigin: string
  expiresAt: number
}
const sessions = new Map<string, CrmSession>()

/** Opens (or reuses, for 10 minutes, in memory only) the user's session in one client's CRM. */
export async function openCrmSession(opts: {
  userId: string
  clientId: string
  linkCrm: string | null
  credential: { email: string; password: string }
  timeoutMs: number
  send?: Send
}): Promise<CrmSession> {
  const baseUrl = crmBaseUrl(opts.linkCrm)
  // One session per CRM: a client's branches may have several.
  const key = `${opts.userId}:${opts.clientId}:${baseUrl}`
  const hit = sessions.get(key)
  if (hit && hit.expiresAt > Date.now()) return hit
  sessions.delete(key)
  try {
    const http = createRubeusHttp(new CookieJar([]), { timeoutMs: opts.timeoutMs, send: opts.send })
    await login(http, opts.credential)
    const environment = findEnvironment(baseUrl, await listEnvironments(http))
    if (!environment) throw new CrmError("session", "Esta conta Rubeus não tem acesso ao CRM deste cliente.")
    if (environment.blocked) throw new CrmError("session", "A Rubeus bloqueou o acesso a este ambiente.")
    const crmOrigin = await openCrm(http, environment)
    if (sessions.size >= MAX_SESSIONS) sessions.delete(sessions.keys().next().value as string)
    const session = { http, crmOrigin, expiresAt: Date.now() + SESSION_TTL_MS }
    sessions.set(key, session)
    return session
  } catch (error) {
    return wrap(error)
  }
}

export function closeCrmSession(userId: string, clientId: string) {
  for (const key of sessions.keys()) if (key.startsWith(`${userId}:${clientId}:`)) sessions.delete(key)
}

/** POST form-encoded to one of the CRM's own endpoints, as the browser does. */
export async function callInternal(
  session: CrmSession,
  userId: string,
  path: string,
  form: Record<string, string | number>,
  ttlMs = SEARCH_TTL_MS,
  method: "GET" | "POST" = "POST"
): Promise<unknown> {
  return (await callInternalRaw(session, userId, path, form, ttlMs, method)).data
}

/** Same as `callInternal`, plus the HTTP status the CRM answered with. */
export async function callInternalRaw(
  session: CrmSession,
  userId: string,
  path: string,
  form: Record<string, string | number>,
  ttlMs = SEARCH_TTL_MS,
  method: "GET" | "POST" = "POST"
): Promise<CrmRawResponse> {
  const host = new URL(session.crmOrigin).hostname
  const body = new URLSearchParams(Object.entries(form).map(([k, v]) => [k, String(v)])).toString()
  return cached(`int:${userId}:${host}:${method}:${path}:${hash(body)}`, ttlMs, () =>
    scheduleForHost(host, async () => {
      try {
        const res = await session.http.request(`crm ${path}`, {
          method,
          url: `${session.crmOrigin}/api/${path}`,
          headers: { Origin: session.crmOrigin, Referer: `${session.crmOrigin}/contatos` },
          ...(method === "POST" ? { form: body } : {}),
        })
        if (res.status === 401 || res.status === 403 || res.status === 419) throw new CrmError("session", "Sua sessão no CRM expirou. Consulte novamente.", res.status)
        const failure = mapHttpFailure(res.status)
        if (failure) throw failure
        return { data: res.data, status: res.status }
      } catch (error) {
        return wrap(error)
      }
    })
  )
}

/** The contact's events, oldest first. One request (`Pessoa/listarEventos`). */
export async function listEvents(session: CrmSession, userId: string, contactId: string): Promise<CrmEvent[]> {
  if (!/^\d+$/.test(contactId)) throw new CrmError("invalid", "Identificador de contato inválido.")
  const data = await callInternal(session, userId, "Pessoa/listarEventos", { id: contactId, indiceFilaRequisicao: 1 }, DETAIL_TTL_MS)
  if ((data as { success?: unknown } | null)?.success === false) throw new CrmError("session", "O CRM não devolveu os eventos deste contato (sessão sem permissão?).")
  return normalizeEvents(data)
}

/** What the CRM received and answered for one event (`Evento/dadosLogChamada`), masked. One request. */
export async function getEventLog(session: CrmSession, userId: string, eventId: string, tipo: string): Promise<CrmEventLog> {
  if (!/^\d+$/.test(eventId)) throw new CrmError("invalid", "Identificador de evento inválido.")
  const data = await callInternal(session, userId, "Evento/dadosLogChamada", { id: eventId, tipo: tipo.slice(0, 200), indiceFilaRequisicao: 1 }, DETAIL_TTL_MS)
  const log = normalizeEventLog(data)
  if (!log) throw new CrmError("session", "O CRM não guardou os dados deste evento.")
  return log
}

/**
 * The CRM's own contact screen: contact, opportunities and the processes the account can see in ONE
 * request (a large answer, so it is cached 60 s and only asked when the user opens a contact).
 */
export async function getContactScreen(session: CrmSession, userId: string, contactId: string): Promise<CrmContactScreen> {
  if (!/^\d+$/.test(contactId)) throw new CrmError("invalid", "Identificador de contato inválido.")
  const data = await callInternal(session, userId, `Navegacao/Tela/5/2/?id=${contactId}`, {}, DETAIL_TTL_MS, "GET")
  const screen = normalizeContactScreen(data)
  if (!screen) throw new CrmError("session", "O CRM não devolveu a ficha deste contato (sessão sem permissão ou contato inexistente).")
  return screen
}

/** One registro with every field (`Oportunidade/dados`, session). */
export async function getRegistroViaSession(session: CrmSession, userId: string, registroId: string): Promise<CrmRegistroDetail> {
  if (!/^\d+$/.test(registroId)) throw new CrmError("invalid", "Identificador de registro inválido.")
  const data = await callInternal(session, userId, "Oportunidade/dados", { id: registroId, apenasOpcoesHabilitados: 1, indiceFilaRequisicao: 1 }, DETAIL_TTL_MS)
  const registro = normalizeRegistro(data)
  if (!registro) throw new CrmError("session", "O CRM não devolveu os dados deste registro.")
  return registro
}

/** Public `Registro/dados` (token + origem): the answer is undocumented, so whatever comes is normalized the same way. */
export async function getRegistroViaPublic(auth: CrmChannelAuth, registroId: string): Promise<CrmRegistroDetail> {
  if (!/^\d+$/.test(registroId)) throw new CrmError("invalid", "Identificador de registro inválido.")
  const registro = normalizeRegistro(await callPublic(auth, "Registro/dados", { id: Number(registroId) }, DETAIL_TTL_MS))
  if (!registro) throw new CrmError("upstream", "O CRM não devolveu os dados deste registro.")
  return registro
}

export type { CrmSession }
export { unwrapDados }
