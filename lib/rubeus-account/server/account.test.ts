import { randomUUID } from "node:crypto"
import { describe, expect, it } from "vitest"
import { listEnvironments, login, openEnrollmentPortal } from "./account"
import { CookieJar } from "./cookie-jar"
import { createRubeusHttp, isAllowedRubeusUrl, type HttpRequest, type HttpResponse, type Send } from "./http"

// Every credential, cookie and token below is generated at run time; nothing reaches Rubeus.
const fake = () => randomUUID().replaceAll("-", "")

const CRM = "https://crmexemplo.apprubeus.com.br"
const ADMIN = "https://admin.portal.apprbs.com.br"
const LOGIN = "https://login.rubeus.com.br"
const environment = { id: 7, name: "Exemplo", url: `${CRM}/`, blocked: false }

const reply = (data: unknown, extra: Partial<HttpResponse> = {}): HttpResponse => ({
  status: 200,
  headers: {},
  data,
  ...extra,
})

function fakeRubeus(overrides: Record<string, (request: HttpRequest) => HttpResponse> = {}) {
  const calls: HttpRequest[] = []
  const secrets = {
    account: fake(),
    crm: fake(),
    once: fake(),
    token: fake(),
    xsrf: `${fake()}%3D`,
    session: fake(),
    client: fake(),
  }
  const routes: Record<string, (request: HttpRequest) => HttpResponse> = {
    [`POST ${LOGIN}/api/login`]: () =>
      reply(
        { success: true, user: { name: "Pessoa", email: "pessoa@exemplo.test" }, requiresTwoFa: false },
        { headers: { "set-cookie": [`rb_session=${secrets.account}; Path=/; HttpOnly`] } }
      ),
    [`GET ${LOGIN}/api/get-user-logged-data`]: () =>
      reply({ success: true, user: { id: 1, requiresTwoFa: false, environmentForcedTwoFa: false } }),
    [`GET ${LOGIN}/api/environments`]: () =>
      reply({
        success: true,
        data: [
          { id: 7, name: "Exemplo", url: `${CRM}/`, deploy_id: null },
          { id: 8, name: "Outro", url: "https://crmoutro.apprubeus.com.br/", deploy_id: 3 },
        ],
      }),
    [`POST ${LOGIN}/api/accesslog`]: () =>
      reply({ success: true, url: `${CRM}/acesso_externo/${secrets.once}?path=home` }),
    [`GET ${CRM}/acesso_externo/${secrets.once}?path=home`]: () =>
      reply("", {
        status: 302,
        headers: {
          location: "/home",
          "set-cookie": [`PHPSESSID=${secrets.crm}; path=/`, `token=${secrets.crm}t; path=/`],
        },
      }),
    [`GET ${CRM}/home`]: () => reply("<html></html>"),
    [`POST ${CRM}/api/App/dados`]: () =>
      reply({ success: true, dados: { link: `${ADMIN}/administrativo/auth`, token: secrets.token, validado: true } }),
    [`GET ${ADMIN}/administrativo/auth/${secrets.token}`]: () => reply("<html></html>"),
    [`GET ${ADMIN}/sanctum/csrf-cookie`]: () =>
      reply("", { status: 204, headers: { "set-cookie": [`XSRF-TOKEN=${secrets.xsrf}; path=/`] } }),
    [`POST ${ADMIN}/api/auth`]: () =>
      reply(
        { data: { user_id: 1 } },
        {
          headers: {
            "set-cookie": [
              `inscricoes_session=${secrets.session}; path=/; httponly`,
              `client_id=${secrets.client}; path=/`,
              "branch=master; domain=.portal.apprbs.com.br; path=/",
            ],
          },
        }
      ),
    ...overrides,
  }
  const send: Send = async (request) => {
    calls.push(request)
    const route = routes[`${request.method} ${request.url}`]
    if (!route) throw Object.assign(new Error(`sem rota ${request.body}`), { code: "ENOTFOUND" })
    return route(request)
  }
  const http = createRubeusHttp(new CookieJar(), { timeoutMs: 1000, send })
  return { http, calls, secrets }
}

const credentials = () => ({ email: "pessoa@exemplo.test", password: fake() })

describe("Rubeus login chain", () => {
  it("logs in, lists environments and opens the enrollment portal in order", async () => {
    const { http, calls, secrets } = fakeRubeus()
    const input = credentials()

    expect(await login(http, input)).toEqual({ name: "Pessoa", email: "pessoa@exemplo.test" })
    expect(JSON.parse(calls[0].body!)).toEqual({ ...input, rememberLogin: false })
    // The browser's own order: login, then the logged user, then the environments.
    expect(calls.map((c) => new URL(c.url).pathname)).toEqual(["/api/login", "/api/get-user-logged-data"])
    // The login host's XHRs carry the header its pages send.
    expect(calls.every((c) => c.headers["X-Requested-With"] === "XMLHttpRequest")).toBe(true)
    expect((await listEnvironments(http)).map((e) => [e.id, e.blocked])).toEqual([
      [7, false],
      [8, true],
    ])

    const cookie = await openEnrollmentPortal(http, environment)
    expect(cookie).toBe(
      `branch=master; client_id=${secrets.client}; inscricoes_session=${secrets.session}; XSRF-TOKEN=${secrets.xsrf}`
    )
    expect(calls.map((c) => `${c.method} ${new URL(c.url).pathname}`).slice(3)).toEqual([
      "POST /api/accesslog",
      `GET /acesso_externo/${secrets.once}`,
      "GET /home",
      "POST /api/App/dados",
      `GET /administrativo/auth/${secrets.token}`,
      "GET /sanctum/csrf-cookie",
      "POST /api/auth",
    ])

    const appDados = calls.find((c) => c.url.endsWith("/api/App/dados"))!
    expect(appDados.headers.Cookie).toContain(`PHPSESSID=${secrets.crm}`)
    // The account session never leaves the login host.
    expect(appDados.headers.Cookie).not.toContain(secrets.account)
    const auth = calls.at(-1)!
    expect(auth.headers["X-XSRF-TOKEN"]).toBe(decodeURIComponent(secrets.xsrf))
    expect(JSON.parse(auth.body!)).toEqual({ jwt: secrets.token })
  })

  it("refuses accounts with two-factor authentication", async () => {
    const { http } = fakeRubeus({ [`POST ${LOGIN}/api/login`]: () => reply({ success: true, requiresTwoFa: true }) })
    await expect(login(http, credentials())).rejects.toMatchObject({ kind: "two_factor" })
  })

  it("asks for a new login, naming the step, when the logged user check fails", async () => {
    const { http } = fakeRubeus({ [`GET ${LOGIN}/api/get-user-logged-data`]: () => reply({}, { status: 401 }) })
    await expect(login(http, credentials())).rejects.toMatchObject({
      kind: "expired",
      message: expect.stringContaining("conta, HTTP 401"),
    })
  })

  it("treats a non-JSON answer to the logged user check as an expired session", async () => {
    const { http } = fakeRubeus({ [`GET ${LOGIN}/api/get-user-logged-data`]: () => reply("<html>login</html>") })
    await expect(login(http, credentials())).rejects.toMatchObject({ kind: "expired" })
  })

  it("refuses two-factor reported only by the logged user check", async () => {
    const { http } = fakeRubeus({
      [`GET ${LOGIN}/api/get-user-logged-data`]: () => reply({ success: true, user: { requiresTwoFa: true } }),
    })
    await expect(login(http, credentials())).rejects.toMatchObject({ kind: "two_factor" })
  })

  it("reports wrong credentials", async () => {
    const { http } = fakeRubeus({ [`POST ${LOGIN}/api/login`]: () => reply({ success: false }, { status: 401 }) })
    await expect(login(http, credentials())).rejects.toMatchObject({ kind: "credentials" })
  })

  it("asks for a new login when the account session expired", async () => {
    const { http } = fakeRubeus({ [`GET ${LOGIN}/api/environments`]: () => reply({}, { status: 401 }) })
    await expect(listEnvironments(http)).rejects.toMatchObject({
      kind: "expired",
      message: expect.stringContaining("ambientes, HTTP 401"),
    })
  })

  it("keeps secrets out of network errors", async () => {
    const { http } = fakeRubeus({
      [`POST ${LOGIN}/api/login`]: (request) => {
        throw Object.assign(new Error(`falhou ${request.body}`), { code: "ECONNREFUSED" })
      },
    })
    const input = credentials()
    const error = await login(http, input).then(
      () => null,
      (e: Error) => e
    )
    expect(error).toMatchObject({ kind: "upstream", code: "ECONNREFUSED" })
    expect(`${error!.message} ${JSON.stringify(error)} ${error!.stack} ${String(error!.cause)}`).not.toContain(
      input.password
    )
  })

  it("refuses a CRM link of another environment", async () => {
    const { http, calls } = fakeRubeus({
      [`POST ${LOGIN}/api/accesslog`]: () =>
        reply({ success: true, url: "https://crmoutro.apprubeus.com.br/acesso_externo/x" }),
    })
    await expect(openEnrollmentPortal(http, environment)).rejects.toMatchObject({ kind: "upstream" })
    expect(calls).toHaveLength(1)
  })

  it("never follows a redirect outside Rubeus", async () => {
    const { http, calls } = fakeRubeus({
      [`GET ${LOGIN}/api/environments`]: () =>
        reply("", { status: 302, headers: { location: "https://evil.example.com/steal" } }),
    })
    await expect(listEnvironments(http)).rejects.toMatchObject({ kind: "upstream" })
    expect(calls).toHaveLength(1)
  })

  it.each([
    ["https://crmx.apprubeus.com.br/home", true],
    ["https://login.rubeus.com.br/api/login", true],
    ["https://crmunasp.rubeus.com.br/", true],
    ["https://rubeus.com.br/", true],
    ["https://a.crmunasp.rubeus.com.br/", true],
    ["https://crmunasp-rubeus.com.br/", false],
    ["https://rubeus.evil.com/", false],
    ["https://crmunasp.rubeus.com.br.evil.com/", false],
    ["http://crmx.apprubeus.com.br/", false],
    ["https://crmx.apprubeus.com.br.evil.com/", false],
    ["https://evil.com/?u=crmx.apprubeus.com.br", false],
    ["https://user@crmx.apprubeus.com.br/", false],
    ["https://crmx.apprubeus.com.br:8443/", false],
  ])("allows %s: %s", (url, allowed) => {
    expect(isAllowedRubeusUrl(url)).toBe(allowed)
  })
})
