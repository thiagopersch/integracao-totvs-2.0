import { describe, expect, it } from "vitest"
import { channelServesCrm, crmKeyOf, crmLinks, NO_BRANCH_CRM_LINK, NO_CRM_LINK, noCrmLinkMessage, resolveCrmLink, type ClientCrmLinks } from "./link"

const own = "https://own.apprubeus.com.br"
const prod = { id: "p", name: "Produção", link: "https://prod.apprubeus.com.br" }
const hml = { id: "h", name: "Homologação", link: "https://hml.apprubeus.com.br" }
const plain: ClientCrmLinks = { linkCrm: own, hasBranches: false, branches: [] }
const branched: ClientCrmLinks = { linkCrm: own, hasBranches: true, branches: [{ id: "b", name: "Centro", crms: [prod, hml] }] }

describe("CRM link of a client", () => {
  it("uses the client link only without branches", () => {
    expect(resolveCrmLink(plain)).toBe(own)
    expect(resolveCrmLink(branched)).toBeNull()
    expect(resolveCrmLink({ ...branched, branches: [] })).toBeNull()
    expect(crmLinks({ ...branched, branches: [] })).toEqual([])
  })

  it("uses the chosen CRM, or the only one", () => {
    expect(resolveCrmLink(branched, "h")).toBe(hml.link)
    expect(resolveCrmLink(branched, "other")).toBeNull()
    expect(resolveCrmLink({ ...branched, branches: [{ id: "b", name: "C", crms: [prod] }] })).toBe(prod.link)
  })

  it("says why there is no link", () => {
    expect(noCrmLinkMessage(plain)).toBe(NO_CRM_LINK)
    expect(noCrmLinkMessage({ ...branched, branches: [] })).toBe(NO_BRANCH_CRM_LINK)
    expect(noCrmLinkMessage(branched)).toBe("Selecione a filial e o CRM")
  })

  it("separates stored logs by CRM host", () => {
    expect(crmKeyOf(branched, hml.link)).toBe("hml.apprubeus.com.br")
    expect(crmKeyOf(branched, "own.apprubeus.com.br/")).toBe("")
    expect(crmKeyOf(branched, null)).toBe("")
  })

  it("never serves one CRM with another's channel", () => {
    const crm = { branchId: "b", crmId: "h", crmsInBranch: 2 }
    expect(channelServesCrm({ branchId: "b", crmId: "h" }, crm)).toBe(true)
    expect(channelServesCrm({ branchId: "b", crmId: "p" }, crm)).toBe(false)
    expect(channelServesCrm({ branchId: "b", crmId: null }, crm)).toBe(false)
    expect(channelServesCrm({ branchId: "b", crmId: null }, { ...crm, crmsInBranch: 1 })).toBe(true)
  })
})
