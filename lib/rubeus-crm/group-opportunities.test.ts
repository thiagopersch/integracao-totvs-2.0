import { describe, expect, it } from "vitest"
import { countOpportunities, groupByProcess } from "./group-opportunities"
import type { CrmOpportunity } from "./types"

const opp = (id: string, processoId: string | null, processo: string | null): CrmOpportunity => ({
  id, curso: null, processoId, processo, etapa: null, status: null, origem: null, processoSeletivo: null,
  unidade: null, localOferta: null, modalidade: null, nivelEnsino: null, responsavel: null, momento: null, minutosEtapa: null,
})

describe("groupByProcess", () => {
  const all = [opp("1", "4", "Graduação - EAD"), opp("2", "1", "Graduação - UNIT PE"), opp("3", "4", "Graduação - EAD"), opp("4", "9", "Pós")]

  it("follows the CRM's process order and drops processes the account cannot see", () => {
    const groups = groupByProcess(all, [{ id: "1", nome: "Graduação - UNIT PE" }, { id: "2", nome: "Vazio" }, { id: "4", nome: "Graduação - EAD" }])
    expect(groups.map((g) => [g.nome, g.opportunities.length])).toEqual([["Graduação - UNIT PE", 1], ["Graduação - EAD", 2]])
    expect(countOpportunities(groups)).toBe(3)
  })

  it("groups by the process each opportunity carries when permissions are unknown", () => {
    const groups = groupByProcess(all)
    expect(groups.map((g) => g.nome)).toEqual(["Graduação - EAD", "Graduação - UNIT PE", "Pós"])
    expect(countOpportunities(groups)).toBe(4)
  })

  it("matches the process by name when the opportunity carries the name instead of the id", () => {
    const groups = groupByProcess([opp("9", "Graduação - EAD", "Graduação - EAD")], [{ id: "4", nome: "Graduação -  EAD" }])
    expect(groups.map((g) => g.opportunities.length)).toEqual([1])
  })

  it("an empty permitted list shows nothing", () => {
    expect(groupByProcess(all, [])).toEqual([])
  })
})
