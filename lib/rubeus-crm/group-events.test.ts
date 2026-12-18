import { describe, expect, it } from "vitest"
import { groupEventsByProcess, NO_REGISTRO_GROUP, normName } from "./group-events"
import type { CrmEvent, CrmOpportunity } from "./types"

const ev = (id: string, momento: string, registroId: string | null, tipo = "Evento"): CrmEvent => ({
  id, momento, tipo, codTipo: null, descricao: null, origem: null, usuario: null, registroId, tituloPagina: null, linkPagina: null, temLog: false,
})
const opp = (id: string, processoId: string, processo: string): CrmOpportunity => ({
  id, curso: null, processoId, processo, etapa: null, status: null, origem: null, processoSeletivo: null,
  unidade: null, localOferta: null, modalidade: null, nivelEnsino: null, responsavel: null, momento: null, minutosEtapa: null,
})

describe("groupEventsByProcess", () => {
  const opps = [opp("10", "3", "Graduação - FITS GO"), opp("11", "4", "Graduação -  EAD")]
  const processes = [{ id: "3", nome: "Graduação - FITS GO" }, { id: "4", nome: "Graduação -  EAD" }]

  it("groups by the registro's process, keeps order and puts the unlinked last", () => {
    const groups = groupEventsByProcess(
      [ev("1", "2026-01-01 10:00:00", "11"), ev("2", "2026-01-01 09:00:00", "10"), ev("3", "2026-01-01 08:00:00", null), ev("4", "2026-01-01 11:00:00", "10")],
      opps,
      processes
    )
    expect(groups.map((g) => [g.nome, g.events.map((e) => e.id)])).toEqual([
      ["Graduação - FITS GO", ["2", "4"]],
      ["Graduação -  EAD", ["1"]],
      ["Sem registro", ["3"]],
    ])
    expect(groups[2].id).toBe(NO_REGISTRO_GROUP)
  })

  it("falls back to the process named at the end of the event type", () => {
    const groups = groupEventsByProcess([ev("1", "2026-01-01 10:00:00", null, "Entrou na etapa Inscrito - Graduação - FITS GO")], opps, processes)
    expect(groups.map((g) => g.nome)).toEqual(["Graduação - FITS GO"])
  })

  it("matches names without caring for accents, case or spaces", () => {
    expect(normName("Graduação -  EAD")).toBe(normName("graduacao - ead"))
  })
})

describe("groupEventsByOrigin", () => {
  it("splits by origin, biggest first, without origin last", async () => {
    const { groupEventsByOrigin } = await import("./group-events")
    const e = (id: string, origem: string | null): CrmEvent => ({ ...ev(id, "2026-01-01 10:00:00", null), origem })
    const groups = groupEventsByOrigin([e("1", "CRM"), e("2", "Ficha de Inscrição"), e("3", "Ficha de Inscrição"), e("4", null), e("5", "Monitoramento de páginas")])
    expect(groups.map((g) => [g.nome, g.events.length])).toEqual([["Ficha de Inscrição", 2], ["CRM", 1], ["Monitoramento de páginas", 1], ["Sem origem", 1]])
  })
})
