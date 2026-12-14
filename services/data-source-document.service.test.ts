import { beforeEach, describe, expect, it, vi } from "vitest";
import { imagePath } from "@/lib/data-sources/document";

const mocks = vi.hoisted(() => ({
  source: vi.fn(),
  document: { findUnique: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
  image: { findMany: vi.fn(), deleteMany: vi.fn(), findUniqueOrThrow: vi.fn(), update: vi.fn() },
  store: vi.fn(),
  config: vi.fn(),
  describe: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: { dataSource: { findFirst: mocks.source }, dataSourceDocument: mocks.document, dataSourceImage: mocks.image } }));
vi.mock("@/lib/upload", () => ({ prepareUpload: vi.fn() }));
vi.mock("@/lib/ai/vision", () => ({ describeImage: mocks.describe }));
vi.mock("@/services/data-source-content.service", () => ({ storeDataSourcePages: mocks.store }));
vi.mock("@/services/ai-settings.service", () => ({ aiSettingsService: { getClientConfig: mocks.config } }));
vi.mock("@/queries/ai-instructions", async () => ({
  getInstructionSet: async () => (await import("@/lib/ai/instructions")).buildInstructionSet([]),
}));

const { dataSourceDocumentService: service } = await import("./data-source-document.service");

const paragraph = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Olá" }] }] };
const withImage = { type: "doc", content: [{ type: "image", attrs: { src: imagePath("s1", "a") } }] };

describe("dataSourceDocumentService", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.source.mockResolvedValue({ id: "s1", title: "Manual", category: { name: "RM" } });
    mocks.image.findMany.mockResolvedValue([]);
  });

  it("procura a fonte só na organização de quem pede", async () => {
    mocks.source.mockResolvedValue(null);
    await expect(service.save("o2", "u1", "s1", paragraph, 0)).rejects.toThrow("Documento não encontrado");
    expect(mocks.source.mock.calls[0][0].where).toMatchObject({ organizationId: "o2", origin: "DOCUMENT" });
    expect(mocks.document.create).not.toHaveBeenCalled();
  });

  it("salva e grava o texto pesquisável", async () => {
    mocks.document.updateMany.mockResolvedValue({ count: 1 });
    expect(await service.save("o1", "u1", "s1", paragraph, 3)).toEqual({ version: 4, pendingImages: 0 });
    expect(mocks.store).toHaveBeenCalledWith(
      "s1",
      [{ url: "/totvs/data-sources/s1/document", title: "Manual", text: "Olá" }],
      { origin: "DOCUMENT", syncStatus: "OK", syncError: null },
    );
  });

  it("não sobrescreve o que outra pessoa salvou", async () => {
    mocks.document.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.save("o1", "u1", "s1", paragraph, 1)).rejects.toThrow("alterado por outra pessoa");
    mocks.document.findUnique.mockResolvedValue({ id: "d1" });
    await expect(service.save("o1", "u1", "s1", paragraph, 0)).rejects.toThrow("alterado por outra pessoa");
    expect(mocks.store).not.toHaveBeenCalled();
  });

  it("transcreve as imagens pendentes e reindexa", async () => {
    mocks.document.findUnique.mockResolvedValue({ content: withImage, version: 1, updatedAt: new Date() });
    mocks.image.findMany.mockResolvedValueOnce([{ id: "a" }]).mockResolvedValue([{ id: "a", description: "Tela GLOBAL" }]);
    mocks.image.findUniqueOrThrow.mockResolvedValue({ data: new Uint8Array([1]), mimeType: "image/webp" });
    mocks.config.mockResolvedValue({ provider: "ANTHROPIC", model: "m", apiKey: "k", timeoutSeconds: 10 });
    mocks.describe.mockResolvedValue("Tela GLOBAL");

    expect(await service.index("o1", "s1")).toMatchObject({ success: true, pageCount: 1 });
    expect(mocks.image.update).toHaveBeenCalledWith({ where: { id: "a" }, data: { description: "Tela GLOBAL" } });
    expect(mocks.store.mock.calls[0][1][0].text).toBe("[Imagem]\nTela GLOBAL");
  });

  it("marca erro quando o assistente não está configurado, sem perder o texto", async () => {
    mocks.document.findUnique.mockResolvedValue({ content: withImage, version: 1, updatedAt: new Date() });
    mocks.image.findMany.mockResolvedValueOnce([{ id: "a" }]).mockResolvedValue([{ id: "a", description: null }]);
    mocks.config.mockResolvedValue(null);

    expect(await service.index("o1", "s1")).toMatchObject({ success: false });
    expect(mocks.store.mock.calls[0][2]).toMatchObject({ syncStatus: "ERROR" });
    expect(mocks.describe).not.toHaveBeenCalled();
  });
});
