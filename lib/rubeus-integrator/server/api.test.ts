import { randomUUID } from "node:crypto"
import { describe, expect, it } from "vitest"
import { openIntegrator } from "@/lib/rubeus-account/server/account"
import { CookieJar } from "@/lib/rubeus-account/server/cookie-jar"
import { createRubeusHttp, type HttpRequest, type HttpResponse, type Send } from "@/lib/rubeus-account/server/http"
import { formatCreatedAt, methodLabel, readPayload, sentenceModule } from "@/lib/rubeus-integrator/format"
import { integratorFilterSchema } from "@/schemas/rubeus-integrator.schema"
import { listIntegratorLogs, methodOptions, sentenceOptions } from "./api"

// Every id and token below is generated at run time; nothing reaches Rubeus.
const fake = () => randomUUID().replaceAll("-", "")

const CRM = "https://crmexemplo.apprubeus.com.br"
const APP = "https://apptotvscrm.rubeus.com.br"
const LOGIN = "https://login.rubeus.com.br"
const environment = { id: 7, name: "Exemplo", url: `${CRM}/`, blocked: false }

const reply = (data: unknown, extra: Partial<HttpResponse> = {}): HttpResponse => ({ status: 200, headers: {}, data, ...extra })

function fakeRubeus(overrides: Record<string, (request: HttpRequest) => HttpResponse> = {}) {
  const calls: HttpRequest[] = []
  const secrets = { once: fake(), token: fake() }
  const routes: Record<string, (request: HttpRequest) => HttpResponse> = {
    [`POST ${LOGIN}/api/accesslog`]: () => reply({ success: true, url: `${CRM}/acesso_externo/${secrets.once}` }),
    [`GET ${CRM}/acesso_externo/${secrets.once}`]: () => reply("<html></html>"),
    [`POST ${CRM}/api/App/dados`]: () => reply({ success: true, dados: { link: `${APP}/auth`, token: secrets.token, validado: true } }),
    [`GET ${APP}/api/auth?token=${secrets.token}`]: () => reply({ success: true, msg: "ok", client: 199, user: "5090", token: "" }),
    [`POST ${APP}/api/getLogData`]: () =>
      reply({ data: [{ sentence: "RB.INT.CAP.003", id: 1, uri: `${CRM}//api/Evento/cadastro`, request: "{}", response: null, created_at: "2026-12-14 15:31:40" }] }),
    [`POST ${APP}/api/search-filter`]: () => reply({ data: [] }),
    ...overrides,
  }
  const send: Send = async (request) => {
    calls.push(request)
    const route = routes[`${request.method} ${request.url}`]
    if (!route) throw new Error("sem rota")
    return route(request)
  }
  return { http: createRubeusHttp(new CookieJar(), { timeoutMs: 1000, send }), calls, secrets }
}

const identity = { client: "199", user: "5090", jwt: "" }
const noFilter = integratorFilterSchema.parse({})

describe("Integração TOTVS", () => {
  it("trades the App/dados token for the client and user ids", async () => {
    const { http, calls, secrets } = fakeRubeus()

    expect(await openIntegrator(http, environment)).toEqual(identity)
    const appDados = calls.find((c) => c.url.endsWith("/api/App/dados"))!
    expect(JSON.parse(appDados.body!)).toMatchObject({ id: "13", linkapi: `${APP}/api/` })
    expect(calls.at(-1)!.url).toBe(`${APP}/api/auth?token=${secrets.token}`)
  })

  it("refuses an answer without the ids", async () => {
    const token = fake()
    const { http } = fakeRubeus({
      [`POST ${CRM}/api/App/dados`]: () => reply({ success: true, dados: { link: `${APP}/auth`, token } }),
      [`GET ${APP}/api/auth?token=${token}`]: () => reply({ success: true, msg: "ok" }),
    })
    await expect(openIntegrator(http, environment)).rejects.toMatchObject({ kind: "upstream" })
  })

  it("reads the latest logs without a filter", async () => {
    const { http, calls } = fakeRubeus()

    const logs = await listIntegratorLogs(http, identity, noFilter)
    expect(logs).toHaveLength(1)
    expect(calls[0].url).toBe(`${APP}/api/getLogData`)
    expect(JSON.parse(calls[0].body!)).toEqual(identity)
  })

  it("searches with the body the page sends", async () => {
    const { http, calls } = fakeRubeus()

    await listIntegratorLogs(http, identity, { sentenceIds: [5822], methods: [`${CRM}//api/Contato/cadastro`], from: "2026-12-01", to: "2026-12-02", success: [false] })
    expect(JSON.parse(calls[0].body!)).toEqual([
      {
        sql: [5822],
        method: [`'${CRM}//api/Contato/cadastro'`],
        created_at: { begin: "2026-12-01 00:00:00", end: "2026-12-02 23:59:59" },
        success: [0],
        search: null,
      },
      identity,
    ])
  })

  it("reports an expired session", async () => {
    const { http } = fakeRubeus({ [`POST ${APP}/api/getLogData`]: () => reply({}, { status: 401 }) })
    await expect(listIntegratorLogs(http, identity)).rejects.toMatchObject({ kind: "expired" })
  })

  it("refuses method values that could break out of the quotes", () => {
    expect(integratorFilterSchema.safeParse({ methods: ["https://x.com/a' OR 1=1"] }).success).toBe(false)
  })

  it("groups sentence ids by code and keeps only well formed methods", () => {
    expect(sentenceOptions([{ label: "B", id: 2 }, { label: "A", id: 1 }, { label: "B", id: 3 }])).toEqual([
      { label: "A", value: "1" },
      { label: "B", value: "2,3" },
    ])
    expect(methodOptions([{ uri: `${CRM}//api/Evento/cadastro`, label: "Evento/cadastro" }, { uri: "x'y", label: "x" }]).map((m) => m.value)).toEqual([
      "totvs",
      `${CRM}//api/Evento/cadastro`,
    ])
  })

  it("formats rows as the table shows them", () => {
    expect([sentenceModule("RB.INT.CAP.001.1"), sentenceModule("RB.INT.INAD.002"), sentenceModule("RB")]).toEqual(["RB.INT.CAP", "RB.INT.INAD", "Outras"])
    expect(methodLabel(`${CRM}//api/Contato/cadastro`)).toBe("api/Contato/cadastro")
    expect(methodLabel("https://storage.googleapis.com/rb-arquivos/x.log")).toBe("Consulta TOTVS")
    expect(formatCreatedAt("2026-12-14 15:31:40")).toBe("14/12/2026 às 15:31:40")
    expect(readPayload('{"a":1}')).toEqual({ kind: "json", text: '{\n  "a": 1\n}' })
    expect(readPayload("1")).toEqual({ kind: "empty" })
    expect(readPayload("não é JSON")).toEqual({ kind: "text", text: "não é JSON" })
  })
})
