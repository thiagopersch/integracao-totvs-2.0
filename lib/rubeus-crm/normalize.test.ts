import { describe, expect, it } from "vitest"
import { normalizeContactDetail, normalizeContactScreen, normalizeContacts, normalizeEventLog, normalizeEvents, normalizeOpportunities, normalizeRegistro, sortEventsAscending } from "./normalize"

// Fictional data shaped like the CRM's answers.
const person = {
  id: "10",
  nome: "FULANO DE TESTE",
  nomeSocial: null,
  codigo: "99",
  cpf: "00000000000",
  mesclada: "0",
  origemNome: "Ficha de Inscrição",
  emails: { principal: "fulano@example.com", secundarios: [{ id: "1", email: "outro@example.com" }] },
  telefones: { principal: "+5500000000000", secundarios: false },
  camposPersonalizados: [{ nome: "RG", valor: null }, { nome: "Consultor", valor: "Ana" }],
  tags: false,
}

describe("rubeus-crm normalize", () => {
  it("reads contacts from plain and wrapped envelopes", () => {
    expect(normalizeContacts({ success: true, dados: [person] })[0]).toMatchObject({ id: "10", email: "fulano@example.com", origem: "Ficha de Inscrição" })
    expect(normalizeContacts({ resultado: { success: true, dados: [person] } })).toHaveLength(1)
    expect(normalizeContacts({ success: true, dados: [] })).toEqual([])
  })

  it("builds the contact detail without empty custom fields", () => {
    const d = normalizeContactDetail({ dados: person })!
    expect(d.emails).toEqual([{ value: "fulano@example.com", principal: true }, { value: "outro@example.com", principal: false }])
    expect(d.camposPersonalizados.filter((f) => f.valor)).toMatchObject([{ nome: "Consultor", valor: "Ana" }])
    expect(d.tags).toEqual([])
  })

  it("reads opportunities", () => {
    const [o] = normalizeOpportunities({ resultado: { dados: [{ id: "5", cursoTitulo: "RH", etapaNome: "Inscrito", minutosEtapa: "37" }] } })
    expect(o).toMatchObject({ id: "5", curso: "RH", etapa: "Inscrito", minutosEtapa: 37 })
  })

  it("lists events oldest first, undated ones last", () => {
    const events = normalizeEvents({
      dados: [
        { id: "3", momento: "2026-12-18 11:49:04", tipoNome: "C" },
        { id: "1", momento: "2026-12-01 09:00:00", tipoNome: "A" },
        { id: "9", tipoNome: "sem data" },
        { id: "2", momento: "2026-12-10 10:00:00", tipoNome: "B" },
      ],
    })
    expect(events.map((e) => e.id)).toEqual(["1", "2", "3", "9"])
  })

  it("is stable for equal moments", () => {
    const e = [{ id: "a", momento: "2026-01-01 00:00:00" }, { id: "b", momento: "2026-01-01 00:00:00" }].map((x) => ({ ...x, tipo: null, codTipo: null, descricao: null, origem: null, usuario: null, registroId: null, tituloPagina: null, linkPagina: null, temLog: false }))
    expect(sortEventsAscending(e).map((x) => x.id)).toEqual(["a", "b"])
  })

  it("never throws on garbage", () => {
    expect(normalizeEvents(null)).toEqual([])
    expect(normalizeContacts("x")).toEqual([])
  })
})

// Fictional data shaped like the CRM's own contact screen and `Oportunidade/dados`.
const screen = {
  success: true,
  dadosPessoa: {
    success: true,
    dados: {
      id: "10", nome: "FULANO DE TESTE", nomeSocial: null, codigo: "99", cpf: "00000000000", datanascimento: "1982-01-01",
      naturezaJuridicaNome: "Física", sexoNome: null, aluno: null, exaluno: "0", canhoto: "1", naoPermitirComunicacao: "0",
      emails: { principal: "fulano@example.com", secundarios: [{ email: "outro@example.com", principal: "0" }] },
      telefones: { principal: "+5500000000000", secundarios: false },
      origens: [{ id: "5", titulo: "Ficha de Inscrição" }, { id: "6", titulo: "Indicação" }],
      tiposPessoas: [{ id: "1", titulo: "Aluno" }],
      tags: false, deficiencias: false,
      basesLegais: [{ id: "1", idbaselegal: "4", base: "Consentimento do titular" }],
      assinaturas: [{ id: "2", assinaturaMontada: "Serviço E-mail | Atendimento" }],
      camposPersonalizados: [{ nome: "RG", valor: null, tipoNome: "Texto", tipoLocal: "1" }, { nome: "Possui nome social?", valor: "1", tipoNome: "Lógico", tipoLocal: "1" }],
      processos: [{ id: "1", nome: "Graduação - A", etapas: [] }, { id: "4", nome: "Graduação - EAD", etapas: [] }],
      oportunidades: [{ id: "7", processo: "4", processoNome: "Graduação - EAD", cursoTitulo: "RH", etapaNome: "Inscrito", minutosEtapa: "37" }],
    },
  },
}

describe("normalizeContactScreen", () => {
  it("reads the complete contact, the opportunities and the visible processes", () => {
    const s = normalizeContactScreen(screen)!
    expect(s.contact.source).toBe("session")
    expect(s.contact.emails).toEqual([{ value: "fulano@example.com", principal: true }, { value: "outro@example.com", principal: false }])
    expect(s.contact.phones).toEqual([{ value: "+5500000000000", principal: true }])
    expect(s.contact.origens.map((o) => o.titulo)).toEqual(["Ficha de Inscrição", "Indicação"])
    expect(s.contact).toMatchObject({ aluno: null, exAluno: false, canhoto: true, naoPermitirComunicacao: false, tags: [], deficiencias: [] })
    expect(s.contact.basesLegais).toEqual(["Consentimento do titular"])
    expect(s.contact.assinaturas).toEqual(["Serviço E-mail | Atendimento"])
    expect(s.contact.camposPersonalizados).toEqual([
      { nome: "RG", valor: "", tipo: "Texto", local: "1" },
      { nome: "Possui nome social?", valor: "Sim", tipo: "Lógico", local: "1" },
    ])
    expect(s.processes).toEqual([{ id: "1", nome: "Graduação - A" }, { id: "4", nome: "Graduação - EAD" }])
    expect(s.opportunities[0]).toMatchObject({ id: "7", processoId: "4", curso: "RH", minutosEtapa: 37 })
  })

  it("returns null for refused or empty answers and never throws", () => {
    expect(normalizeContactScreen({ success: false, erro: ["x"] })).toBeNull()
    expect(normalizeContactScreen(null)).toBeNull()
    expect(normalizeContactScreen("lixo")).toBeNull()
  })

  it("says nothing about processes when the CRM did not send them", () => {
    const dados: Record<string, unknown> = { ...screen.dadosPessoa.dados }
    delete dados.processos
    expect(normalizeContactScreen({ dadosPessoa: { dados } })!.processes).toBeNull()
  })
})

describe("normalizeRegistro", () => {
  const registro = {
    success: true,
    dados: {
      id: "55", processoNome: "Graduação - FITS GO", etapaNome: "Inscrito Parcial", statusNome: "Em andamento", minutosEtapa: "132",
      momentoCriacao: "2026-12-18 14:11:46", dataProva: null, contexto: { contextoItem: "1", contextoSubItem: null },
      camposPersonalizados: [
        { nome: "Link", valor: "https://example.com/x", tipoNome: "Texto", tipoLocal: "2" },
        { nome: "Consultor", valor: null, tipoNome: "Texto", tipoLocal: "2" },
        { nome: "RG", valor: "123", tipoNome: "Texto", tipoLocal: "1" },
      ],
      pessoas: [{ id: "1", nome: "FULANO", principal: "1", tipoNome: "Aluno", emails: [{ email: "f@example.com", principal: "1" }], telefones: [{ telefone: "+5500", principal: "0" }] }],
      historico: [{ momento: "2026-12-18 14:11:46", personaNome: "Fluxo", responsavelNome: null, usuarioNome: "Ana" }],
    },
  }

  it("lists every labeled field, even empty ones, with the moments as they come", () => {
    const r = normalizeRegistro(registro)!
    const by = (k: string) => r.fields.find((f) => f.key === k)!
    expect(by("processoNome")).toMatchObject({ label: "Processo", value: "Graduação - FITS GO" })
    expect(by("minutosEtapa").value).toBe("2h 12min")
    expect(by("momentoCriacao")).toMatchObject({ kind: "moment", value: "2026-12-18 14:11:46" })
    expect(by("dataProva")).toMatchObject({ kind: "date", value: "" })
    expect(r.contexto).toEqual([{ label: "Item", value: "1" }])
  })

  it("keeps only the registro's custom fields (the contact's belong to the contact tab)", () => {
    const r = normalizeRegistro(registro)!
    expect(r.customFields.map((c) => c.nome)).toEqual(["Link", "Consultor"])
  })

  it("reads people with their main e-mail/phone and the history", () => {
    const r = normalizeRegistro(registro)!
    expect(r.people[0]).toMatchObject({ nome: "FULANO", principal: true })
    expect(r.people[0].emails).toEqual([{ value: "f@example.com", principal: true }])
    expect(r.people[0].phones).toEqual([{ value: "+5500", principal: false }])
    expect(r.history[0]).toMatchObject({ persona: "Fluxo", usuario: "Ana", responsavel: null })
  })

  it("returns null without an id", () => {
    expect(normalizeRegistro({ success: true, dados: {} })).toBeNull()
    expect(normalizeRegistro(undefined)).toBeNull()
  })
})

describe("events (list with groups and log)", () => {
  const body = {
    success: true,
    dados: [
      { agrupado: 1, processoNavegacao: "p", eventos: [{ id: "5", momento: "2026-01-01 10:00:00", tipoNome: "Visualizou a página", oportunidade: null, tituloPagina: "Pág", linkPagina: "https://example.com/x", logChamada: "9" }] },
      { id: "6", momento: "2026-01-01 09:00:00", tipoNome: "E-mail automático", codTipo: "EMAIL_AUTOMATICO", descricao: "<p><b>Modelo: </b>X</p>", oportunidade: "77", curso: "1", logChamada: null },
    ],
  }
  it("flattens groups, sorts ascending and keeps the registro link", () => {
    const events = normalizeEvents(body)
    expect(events.map((e) => e.id)).toEqual(["6", "5"])
    expect(events[0]).toMatchObject({ registroId: "77", codTipo: "EMAIL_AUTOMATICO", temLog: false })
    expect(events[1]).toMatchObject({ registroId: null, tituloPagina: "Pág", temLog: true })
  })
  it("parses the JSON-in-string log and masks secrets", () => {
    const log = normalizeEventLog({
      success: true,
      dados: { dados: JSON.stringify({ tipo: "152", token: "abc", historicoNavegacao: { dispositivo: "Computador" } }), resultado: JSON.stringify({ success: true }), momento: "2026-01-01 10:00:00" },
    })!
    expect(JSON.parse(log.received!)).toEqual({ tipo: "152", token: "********", historicoNavegacao: { dispositivo: "Computador" } })
    expect(JSON.parse(log.result!)).toEqual({ success: true })
    expect(log.momento).toBe("2026-01-01 10:00:00")
  })
  it("returns null for a refused or empty log", () => {
    expect(normalizeEventLog({ success: false })).toBeNull()
    expect(normalizeEventLog({ success: true, dados: {} })).toBeNull()
    expect(normalizeEventLog(null)).toBeNull()
  })
})
