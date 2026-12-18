import { describe, expect, it } from "vitest"
import { normalizeContactDetail, normalizeContacts, normalizeEvents, normalizeOpportunities, sortEventsAscending } from "./normalize"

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
    expect(d.emailsSecundarios).toEqual(["outro@example.com"])
    expect(d.camposPersonalizados).toEqual([{ nome: "Consultor", valor: "Ana" }])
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
    const e = [{ id: "a", momento: "2026-01-01 00:00:00" }, { id: "b", momento: "2026-01-01 00:00:00" }].map((x) => ({ ...x, tipo: null, descricao: null, origem: null, usuario: null }))
    expect(sortEventsAscending(e).map((x) => x.id)).toEqual(["a", "b"])
  })

  it("never throws on garbage", () => {
    expect(normalizeEvents(null)).toEqual([])
    expect(normalizeContacts("x")).toEqual([])
  })
})
