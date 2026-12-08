import { describe, expect, it, vi } from "vitest"

const getContracts = vi.fn()
vi.mock("@/lib/prisma", () => ({ prisma: {} }))
vi.mock("@/services/client-dashboard.service", () => ({ clientDashboardService: { getContracts, getProjects: vi.fn() } }))
vi.mock("@/services/data-source-knowledge.service", () => ({
  dataSourceKnowledgeService: {
    retrieve: vi.fn(async () => ({ block: "<doc/>", sources: [{ title: "T", link: "https://x" }] })),
  },
}))
vi.mock("@/services/demand.service", () => ({ searchDemandIds: vi.fn() }))
vi.mock("@/services/lookup.service", () => ({ lookupService: { search: vi.fn() } }))

const { createAssistantTools } = await import("./ai-assistant-tools.service")

const scope = { organizationId: "o", permissions: [] as string[], allowedClientIds: ["c1"], analystScope: undefined }

describe("createAssistantTools", () => {
  it("offers only documentation without read grants and refuses the rest", async () => {
    const { agent, sources } = createAssistantTools(scope)
    expect(agent.tools.map((t) => t.name)).toEqual(["search_docs"])
    await expect(agent.execute("client_contracts", { clientId: "c1" })).resolves.toContain("indisponível")
    await expect(agent.execute("search_docs", { query: "x" })).resolves.toBe("<doc/>")
    expect(sources()).toEqual([{ title: "T", link: "https://x" }])
  })

  it("keeps the client scope", async () => {
    const { agent } = createAssistantTools({ ...scope, permissions: ["contracts:read"] })
    await expect(agent.execute("client_contracts", { clientId: "other" })).resolves.toContain("fora do escopo")
    expect(getContracts).not.toHaveBeenCalled()
  })
})
