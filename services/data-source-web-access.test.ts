import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  findFirst: vi.fn(),
  update: vi.fn(),
  store: vi.fn(),
  pages: vi.fn(),
  hosts: vi.fn(),
  search: vi.fn(),
}))

vi.mock("@/lib/url-safety.server", () => ({ safeHttpGet: mocks.get }))
vi.mock("@/lib/prisma", () => ({ prisma: { dataSource: { findFirst: mocks.findFirst, update: mocks.update } } }))
vi.mock("@/services/data-source-content.service", () => ({ storeDataSourcePages: mocks.store }))
vi.mock("@/queries/data-source-knowledge", () => ({ getKnowledgePages: mocks.pages, getWebSearchHosts: mocks.hosts }))
vi.mock("@/lib/ai/web-search", () => ({ searchWeb: mocks.search, NOT_FOUND: "NADA_ENCONTRADO" }))
vi.mock("@/queries/ai-instructions", async () => ({
  getInstructionSet: async () => (await import("@/lib/ai/instructions")).buildInstructionSet([]),
}))

const { dataSourceSyncService } = await import("./data-source-sync.service")
const { dataSourceKnowledgeService } = await import("./data-source-knowledge.service")
const { webHosts, isAllowedHost } = await import("@/lib/data-sources/web-hosts")

const source = { id: "s1", link: "https://tdn.totvs.com/a", origin: "LINK", includeChildren: true, pageCount: 0 }
const response = (status: number, headers: Record<string, string> = {}) => ({ status, headers, data: "" })

describe("sincronização de site que recusa download", () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.findFirst.mockResolvedValue(source)
  })

  it.each([
    ["HTTP 403", response(403)],
    ["desafio da Cloudflare", response(503, { "cf-mitigated": "challenge" })],
  ])("marca como consulta pela web (%s)", async (_label, blocked) => {
    mocks.get.mockResolvedValue(blocked)
    expect(await dataSourceSyncService.sync("o1", "s1")).toMatchObject({ success: true, web: true })
    expect(mocks.update.mock.calls[0][0].data).toMatchObject({ syncStatus: "WEB", syncError: null })
    expect(mocks.store).not.toHaveBeenCalled()
  })

  it("página que exige login continua sendo erro", async () => {
    mocks.get.mockResolvedValue(response(401))
    expect(await dataSourceSyncService.sync("o1", "s1")).toMatchObject({ success: false })
    expect(mocks.update.mock.calls[0][0].data.syncStatus).toBe("ERROR")
  })

  it("identifica o app no User-Agent", async () => {
    mocks.get.mockResolvedValue(response(403))
    await dataSourceSyncService.sync("o1", "s1")
    expect(mocks.get.mock.calls[0][1].headers["User-Agent"]).toBe("integracao-totvs-docs/1.0")
  })
})

describe("retrieve com busca web", () => {
  const web = { config: { provider: "ANTHROPIC" as const, model: "m", apiKey: "k", timeoutSeconds: 30 } }
  const found = { text: "Use ReadView.", sources: [{ title: "TBC", link: "https://tdn.totvs.com/b" }] }

  beforeEach(() => {
    vi.resetAllMocks()
    mocks.pages.mockResolvedValue([])
    mocks.hosts.mockResolvedValue(["tdn.totvs.com"])
  })

  it("inclui o resultado da web no bloco e nas fontes", async () => {
    mocks.search.mockResolvedValue(found)
    const result = await dataSourceKnowledgeService.retrieve("o1", "ReadView", web)
    expect(result.block).toContain("Use ReadView.")
    expect(result.block.startsWith("<documentacao_referencia>")).toBe(true)
    expect(result.sources).toEqual(found.sources)
  })

  it("não busca na web sem a configuração de IA", async () => {
    await dataSourceKnowledgeService.retrieve("o1", "ReadView")
    expect(mocks.search).not.toHaveBeenCalled()
  })

  it("falha da busca vira aviso, sem derrubar o assistente", async () => {
    mocks.search.mockRejectedValue(new Error("boom"))
    const result = await dataSourceKnowledgeService.retrieve("o1", "ReadView", web)
    expect(result).toMatchObject({ block: "", sources: [] })
    expect(result.warning).toContain("indisponível")
  })
})

describe("domínios pesquisáveis", () => {
  it("usa só o domínio, sem repetir", () => {
    expect(webHosts(["https://www.tdn.totvs.com/a", "https://tdn.totvs.com/b?x=1", "nada"])).toEqual(["tdn.totvs.com"])
  })

  it("aceita subdomínio e recusa domínio parecido", () => {
    expect(isAllowedHost("docs.totvs.com", ["totvs.com"])).toBe(true)
    expect(isAllowedHost("faketotvs.com", ["totvs.com"])).toBe(false)
  })
})
