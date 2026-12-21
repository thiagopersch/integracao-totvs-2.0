import { ADMIN_ORIGIN, buildCookieHeader, decodeXsrf, missingCookieNames } from "@/lib/ps-docs/credential"
import { RubeusAccountError } from "@/lib/rubeus-account/server/errors"
import { INTEGRATOR_ORIGIN, isAllowedRubeusUrl, LOGIN_ORIGIN, type RubeusHttp } from "@/lib/rubeus-account/server/http"
import type { RubeusAccount } from "@/lib/rubeus-account/types"

/**
 * The same requests a browser makes from "Rubeus Account" to "Inscrições e matrículas":
 * login → environments → accesslog ("Acessar") → CRM → App/dados → portal admin session
 * (or "Integração TOTVS" session).
 * Stateless: the only memory is the caller's cookie jar.
 */

export interface RubeusEnvironment {
  id: number
  name: string
  url: string
  /** `deploy_id` set: Rubeus disables "Acessar" for it. */
  blocked: boolean
}

type Json = Record<string, unknown>

const obj = (value: unknown): Json =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {}
const text = (value: unknown) => (typeof value === "string" ? value : "")
const isOk = (status: number) => status >= 200 && status < 300
const isSessionStatus = (status: number) => status === 401 || status === 403 || status === 419

const browserHeaders = (origin: string, path = "/") => ({ Origin: origin, Referer: `${origin}${path}` })

/**
 * Headers of the login host's own XHRs. Its pages send `X-Requested-With`; without it the host may
 * answer a session check with a redirect to the HTML login page instead of JSON, which reads as
 * an expired session.
 */
const loginHeaders = (path = "/") => ({ ...browserHeaders(LOGIN_ORIGIN, path), "X-Requested-With": "XMLHttpRequest" })

const upstream = (step: string, status?: number) =>
  new RubeusAccountError(
    "upstream",
    `A Rubeus não respondeu como esperado (${step}${status ? `, HTTP ${status}` : ""})`,
    { step, status }
  )

const expired = (step: string, status?: number) =>
  new RubeusAccountError(
    "expired",
    `Sua sessão na Rubeus expirou — entre novamente. (${step}${status ? `, HTTP ${status}` : ""})`,
    { step, status }
  )

const twoFactor = (step: string, status?: number) =>
  new RubeusAccountError(
    "two_factor",
    "Não é possível no momento: a sua conta Rubeus está com a autenticação de dois fatores ativada.",
    { step, status }
  )

/**
 * What the browser asks right after `api/login`: the account of the new session. It is the page's
 * own check that the login took hold, so it runs before anything else uses the session.
 */
async function confirmSession(http: RubeusHttp): Promise<void> {
  const step = "conta"
  const res = await http.request(step, {
    method: "GET",
    url: `${LOGIN_ORIGIN}/api/get-user-logged-data`,
    headers: loginHeaders(),
  })
  if (isSessionStatus(res.status)) throw expired(step, res.status)
  if (!isOk(res.status)) throw upstream(step, res.status)
  const body = obj(res.data)
  if (body.requiresTwoFa === true || obj(body.user).requiresTwoFa === true) throw twoFactor(step, res.status)
  if (body.success !== true) throw expired(step, res.status)
}

export async function login(http: RubeusHttp, input: { email: string; password: string }): Promise<RubeusAccount> {
  const step = "login"
  const res = await http.request(step, {
    method: "POST",
    url: `${LOGIN_ORIGIN}/api/login`,
    headers: loginHeaders(),
    // `rememberLogin: false`: nothing of this session needs to outlive the page.
    json: { email: input.email, password: input.password, rememberLogin: false },
  })
  const body = obj(res.data)

  if (res.status === 429) {
    throw new RubeusAccountError(
      "rate_limited",
      "A Rubeus bloqueou novas tentativas por enquanto. Aguarde alguns minutos.",
      { step, status: res.status }
    )
  }
  if (res.status >= 500) throw upstream(step, res.status)
  if (body.requiresTwoFa === true || obj(body.user).requiresTwoFa === true) throw twoFactor(step, res.status)
  if (!isOk(res.status) || body.success !== true) {
    throw new RubeusAccountError("credentials", "E-mail ou senha da Rubeus inválidos.", { step, status: res.status })
  }
  await confirmSession(http)
  const user = obj(body.user)
  return { name: text(user.name) || input.email, email: text(user.email) || input.email }
}

export async function listEnvironments(http: RubeusHttp): Promise<RubeusEnvironment[]> {
  const step = "ambientes"
  const res = await http.request(step, {
    method: "GET",
    url: `${LOGIN_ORIGIN}/api/environments`,
    headers: loginHeaders(),
  })
  if (isSessionStatus(res.status)) throw expired(step, res.status)
  if (!isOk(res.status)) throw upstream(step, res.status)
  const body = obj(res.data)
  if (body.success !== true) throw expired(step, res.status)
  if (!Array.isArray(body.data)) throw upstream(step, res.status)

  return body.data
    .map(obj)
    .map((e) => ({
      id: Number(e.id),
      name: text(e.name),
      url: text(e.url),
      blocked: e.deploy_id !== null && e.deploy_id !== undefined,
    }))
    .filter((e) => Number.isInteger(e.id) && !!e.url)
}

/** The "Inscrições e matrículas" entry of the CRM's app catalog, as the CRM posts it to App/dados. */
function enrollmentApp(crmOrigin: string) {
  return {
    id: "22",
    titulo: "Inscrições e matrículas...",
    imagem: `${crmOrigin}/ui/img/logo-ps.svg`,
    ativado: "1",
    contratado: "0",
    tipo: "1",
    categoria: "9",
    categoriaNome: "Sistemas de Gestão",
    descricao: "Facilite o processo de inscrições e matrículas. Controle dados, pagamentos e Status de forma prática.",
    linkTermosContrato: null,
    linkLP: null,
    detalhesDaCompra: null,
    periodoTesteGratuito: null,
    valorMensal: null,
    autenticacaoPorLinkExterno: "1",
    linkRedirecionamento: `${ADMIN_ORIGIN}/administrativo/auth`,
    linkapi: `${ADMIN_ORIGIN}/api`,
    etiquetas: [22, 20, 13],
    mostrarApp: "1",
    posicaoApp: "0",
  }
}

/** "Acessar": asks Rubeus Account for the one-time CRM link and opens it (sets the CRM cookies). */
export async function openCrm(http: RubeusHttp, environment: RubeusEnvironment): Promise<string> {
  const step = "acessar"
  const res = await http.request(step, {
    method: "POST",
    url: `${LOGIN_ORIGIN}/api/accesslog`,
    headers: loginHeaders("/ambientes/"),
    json: { environment: environment.id, url: environment.url },
  })
  if (isSessionStatus(res.status)) throw expired(step, res.status)
  const link = text(obj(res.data).url)
  if (!isOk(res.status) || !link) throw upstream(step, res.status)

  // The link must lead to the CRM of the chosen environment, nowhere else.
  if (
    !isAllowedRubeusUrl(link) ||
    !isAllowedRubeusUrl(environment.url) ||
    new URL(link).hostname !== new URL(environment.url).hostname
  ) {
    throw new RubeusAccountError("upstream", "A Rubeus indicou um endereço de CRM diferente do ambiente escolhido", {
      step,
    })
  }
  const crm = await http.request("crm", {
    method: "GET",
    url: link,
    headers: { Referer: `${LOGIN_ORIGIN}/`, Accept: "text/html,*/*" },
  })
  if (!isOk(crm.status)) throw upstream("crm", crm.status)
  return new URL(link).origin
}

/** The "Integração TOTVS" entry of the CRM's app catalog, as the CRM posts it to App/dados. */
function integratorApp(crmOrigin: string) {
  return {
    id: "13",
    titulo: "Integração TOTVS",
    imagem: `${crmOrigin}/ui/img/integracaototvs.svg`,
    ativado: "1",
    contratado: "0",
    tipo: "1",
    categoria: "9",
    categoriaNome: "Sistemas de Gestão",
    descricao: "Integre a plataforma com TOTVS facilmente. Conecte processos e dados de forma rápida e segura.",
    linkTermosContrato: null,
    linkLP: null,
    detalhesDaCompra: null,
    periodoTesteGratuito: null,
    valorMensal: null,
    autenticacaoPorLinkExterno: "1",
    linkRedirecionamento: `${INTEGRATOR_ORIGIN}/auth`,
    linkapi: `${INTEGRATOR_ORIGIN}/api/`,
    etiquetas: [3, 22, 20, 13],
    mostrarApp: "1",
    posicaoApp: "0",
  }
}

/** Asks the CRM for the one-time link and token of one of its apps, which must live at `origin`. */
async function appToken(
  http: RubeusHttp,
  crmOrigin: string,
  app: { payload: unknown; origin: string; name: string }
): Promise<{ link: string; token: string }> {
  const step = "App/dados"
  const res = await http.request(step, {
    method: "POST",
    url: `${crmOrigin}/api/App/dados`,
    headers: browserHeaders(crmOrigin, "/home"),
    json: app.payload,
  })
  const dados = obj(obj(res.data).dados)
  const link = text(dados.link).replace(/\/+$/, "")
  const token = text(dados.token)
  if (!isOk(res.status) || obj(res.data).success !== true || !link || !token) {
    throw new RubeusAccountError(
      "upstream",
      `O CRM não liberou o acesso a ${app.name} — confira se o seu usuário tem esse aplicativo neste cliente.`,
      { step, status: res.status }
    )
  }
  if (!isAllowedRubeusUrl(link) || new URL(link).origin !== app.origin || !/^[\w.-]+$/.test(token))
    throw upstream(step, res.status)
  return { link, token }
}

/** What "Integração TOTVS" keeps in the browser's localStorage and sends with every request. */
export interface IntegratorIdentity {
  client: string
  user: string
  jwt: string
}

/**
 * Opens "Integração TOTVS" of one environment: its page at `link/token` trades the token at
 * `GET api/auth` for the client and user ids the log requests need.
 */
export async function openIntegrator(http: RubeusHttp, environment: RubeusEnvironment): Promise<IntegratorIdentity> {
  const crmOrigin = await openCrm(http, environment)
  const { token } = await appToken(http, crmOrigin, {
    payload: integratorApp(crmOrigin),
    origin: INTEGRATOR_ORIGIN,
    name: "Integração TOTVS",
  })

  const step = "autenticação no Integrador"
  const res = await http.request(step, {
    method: "GET",
    url: `${INTEGRATOR_ORIGIN}/api/auth?token=${token}`,
    headers: { Referer: `${INTEGRATOR_ORIGIN}/auth/${token}`, "Content-Type": "application/json" },
  })
  const body = obj(res.data)
  const id = (v: unknown) => (typeof v === "number" || typeof v === "string" ? String(v) : "")
  const identity = { client: id(body.client), user: id(body.user), jwt: text(body.token) }
  if (!isOk(res.status) || body.success !== true || body.msg !== "ok" || !identity.client || !identity.user) {
    throw upstream(step, res.status)
  }
  return identity
}

/**
 * Opens "Inscrições e matrículas" of one environment and returns the portal admin `Cookie` string
 * the tools already work with.
 */
export async function openEnrollmentPortal(http: RubeusHttp, environment: RubeusEnvironment): Promise<string> {
  const crmOrigin = await openCrm(http, environment)
  const { link, token } = await appToken(http, crmOrigin, {
    payload: enrollmentApp(crmOrigin),
    origin: ADMIN_ORIGIN,
    name: "Inscrições e matrículas",
  })

  // `link/token` is the portal's page; in a browser its script then asks for the CSRF cookie and
  // trades the token for the session.
  const page = await http.request("portal", {
    method: "GET",
    url: `${link}/${token}`,
    headers: { Referer: `${crmOrigin}/`, Accept: "text/html,*/*" },
  })
  if (!isOk(page.status)) throw upstream("portal", page.status)

  const adminHeaders = browserHeaders(ADMIN_ORIGIN, "/administrativo/home")
  const csrf = await http.request("csrf", {
    method: "GET",
    url: `${ADMIN_ORIGIN}/sanctum/csrf-cookie`,
    headers: adminHeaders,
  })
  if (!isOk(csrf.status)) throw upstream("csrf", csrf.status)

  const xsrf = http.jar.get(ADMIN_ORIGIN, "XSRF-TOKEN")
  const auth = await http.request("autenticação no portal", {
    method: "POST",
    url: `${ADMIN_ORIGIN}/api/auth`,
    headers: { ...adminHeaders, ...(xsrf ? { "X-XSRF-TOKEN": decodeXsrf(xsrf) } : {}) },
    json: { jwt: token },
  })
  if (!isOk(auth.status)) throw upstream("autenticação no portal", auth.status)

  const credentials = {
    session: http.jar.get(ADMIN_ORIGIN, "inscricoes_session") ?? "",
    xsrf: http.jar.get(ADMIN_ORIGIN, "XSRF-TOKEN") ?? "",
    clientId: http.jar.get(ADMIN_ORIGIN, "client_id") ?? "",
    branch: http.jar.get(ADMIN_ORIGIN, "branch") ?? "master",
  }
  const cookie = buildCookieHeader(credentials)
  const missing = missingCookieNames(cookie)
  if (missing.length) {
    throw new RubeusAccountError("upstream", `O portal admin não devolveu o(s) cookie(s): ${missing.join(", ")}`, {
      step: "autenticação no portal",
    })
  }
  return cookie
}
