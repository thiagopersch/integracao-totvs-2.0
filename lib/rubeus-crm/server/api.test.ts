import { beforeEach, describe, expect, it } from "vitest"
import type { HttpRequest, HttpResponse, Send } from "@/lib/rubeus-account/server/http"
import { callPublic, crmBaseUrl, getContact, listOpportunities, searchContacts, searchParams, validateTerm, type CrmChannelAuth } from "./api"
import { CrmError } from "./errors"
import { resetGatewayForTests } from "./gateway"

// Everything here is a mock: nothing reaches a real CRM.
const TOKEN = "tok-secret-1234567890"
let calls: HttpRequest[] = []

function auth(respond: (req: HttpRequest) => Partial<HttpResponse>, id = "ch1"): CrmChannelAuth {
  const send: Send = async (req) => {
    calls.push(req)
    return { status: 200, headers: {}, data: { success: true, dados: [] }, ...respond(req) }
  }
  return { baseUrl: "https://cliente.apprubeus.com.br", origem: 7, token: TOKEN, channelId: id, timeoutMs: 1000, send }
}

beforeEach(() => {
  calls = []
  resetGatewayForTests()
})

describe("rubeus-crm api", () => {
  it("only accepts Rubeus CRM links", () => {
    expect(crmBaseUrl("cliente.apprubeus.com.br")).toBe("https://cliente.apprubeus.com.br")
    expect(crmBaseUrl("https://cliente.apprubeus.com.br/contatos")).toBe("https://cliente.apprubeus.com.br")
    expect(() => crmBaseUrl("https://evil.example.com")).toThrow(CrmError)
    expect(() => crmBaseUrl("")).toThrow(CrmError)
    // Always rebuilt as https on the default port, whatever the saved link says.
    expect(crmBaseUrl("http://cliente.apprubeus.com.br:8080")).toBe("https://cliente.apprubeus.com.br")
    expect(() => crmBaseUrl("https://cliente.apprubeus.com.br.evil.com")).toThrow(CrmError)
  })

  it("maps each kind of search to the CRM's parameter", () => {
    expect(searchParams("cpf", "514.633.524-92")).toEqual({ cpf: "51463352492" })
    expect(searchParams("cnpj", "00.000.000/0001-00")).toEqual({ cnpj: "00000000000100", naturezaJuridica: 2 })
    expect(searchParams("telefone", "(37) 99999-0000")).toEqual({ telefone: "37999990000" })
    expect(searchParams("nomeSocial", " Ana ")).toEqual({ nome: "Ana" })
  })

  it("rejects bad terms before any request", async () => {
    expect(validateTerm("cpf", "123")).toMatch(/CPF/)
    expect(validateTerm("nome", "ab")).toMatch(/3 letras/)
    expect(validateTerm("email", "sem-arroba")).toMatch(/e-mail/i)
    await expect(searchContacts(auth(() => ({})), "nome", "ab")).rejects.toMatchObject({ kind: "invalid" })
    expect(calls).toHaveLength(0)
  })

  it("posts JSON with origem and token to /api/<path>, and caches identical calls", async () => {
    const a = auth(() => ({ data: { success: true, dados: [{ id: "1", nome: "Ana Teste", nomeSocial: "Ani" }] } }))
    const first = await searchContacts(a, "nome", "Ana")
    await searchContacts(a, "nome", "Ana")
    expect(first.contacts[0]).toMatchObject({ id: "1", nome: "Ana Teste" })
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe("https://cliente.apprubeus.com.br/api/Contato/dadosPessoas")
    const body = JSON.parse(calls[0].body!)
    expect(body).toMatchObject({ origem: 7, token: TOKEN, nome: "Ana" })
  })

  it("narrows nome social locally and flags it", async () => {
    const a = auth(() => ({ data: { success: true, dados: [{ id: "1", nome: "Ana", nomeSocial: "Ani Souza" }, { id: "2", nome: "Ana B", nomeSocial: null }] } }))
    const r = await searchContacts(a, "nomeSocial", "ani")
    expect(r.localNarrowing).toBe(true)
    expect(r.contacts.map((c) => c.id)).toEqual(["1"])
  })

  it("caps displayed results", async () => {
    const dados = Array.from({ length: 130 }, (_, i) => ({ id: String(i + 1), nome: `Pessoa ${i}` }))
    const r = await searchContacts(auth(() => ({ data: { success: true, dados } })), "nome", "Pessoa")
    expect(r.contacts).toHaveLength(100)
    expect(r.total).toBe(130)
    expect(r.truncated).toBe(true)
  })

  it("maps HTTP failures without retrying and without leaking the token", async () => {
    for (const [status, kind] of [[401, "credentials"], [429, "rate_limited"], [503, "upstream"]] as const) {
      resetGatewayForTests()
      calls = []
      const err = (await callPublic(auth(() => ({ status }), `c${status}`), "Contato/dadosPessoa", { id: 1 }).catch((e) => e)) as CrmError
      expect(err).toBeInstanceOf(CrmError)
      expect(err.kind).toBe(kind)
      expect(err.message).not.toContain(TOKEN)
      expect(calls).toHaveLength(1)
    }
  })

  it("treats success:false as a refused channel", async () => {
    const err = (await callPublic(auth(() => ({ data: { success: false, mensagem: "Token inválido" } })), "Contato/dadosPessoa", { id: 1 }).catch((e) => e)) as CrmError
    expect(err.kind).toBe("credentials")
    expect(err.message).not.toContain(TOKEN)
  })

  it("validates contact ids and reads the resultado envelope", async () => {
    await expect(getContact(auth(() => ({})), "1 OR 1=1")).rejects.toMatchObject({ kind: "invalid" })
    const ops = await listOpportunities(auth(() => ({ data: { resultado: { success: true, dados: [{ id: "9", cursoTitulo: "RH" }] } } })), "5")
    expect(ops[0]).toMatchObject({ id: "9", curso: "RH" })
  })
})
