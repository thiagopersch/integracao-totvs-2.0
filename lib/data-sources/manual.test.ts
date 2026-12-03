import { describe, expect, it } from "vitest";
import { buildManualPages, rebaseManualUrl, type ManualFile } from "./manual";
import { MAX_MANUAL_BYTES, MAX_MANUAL_FILES } from "./manual-limits";

const link = "https://tdn.totvs.com/pages/releaseview.action?pageId=1";
const base = { link, title: "API de Usuários", text: "", files: [] as ManualFile[] };
const file = (name: string, content: string): ManualFile => ({ name, content, size: content.length });

describe("buildManualPages", () => {
  it("não gera página quando nada foi informado", () => {
    expect(buildManualPages({ ...base, text: "   \n " })).toEqual([]);
  });

  it("texto colado vira uma página com o link da fonte", () => {
    expect(buildManualPages({ ...base, text: " GET /api/users \r\n" })).toEqual([{ url: link, title: "API de Usuários", text: "GET /api/users" }]);
  });

  it("extrai o conteúdo principal de um HTML salvo do Confluence", () => {
    const html = `<html><head><title>x</title></head><body><nav>Menu</nav><h1 id="title-text">Usuários</h1><div id="main-content"><p>Lista os usuários.</p></div></body></html>`;
    const [page] = buildManualPages({ ...base, files: [file("usuarios.html", html)] });
    expect(page.url).toBe(`${link}#usuarios.html`);
    expect(page.title).toBe("Usuários");
    expect(page.text).toBe("Lista os usuários.");
  });

  it("não repete a URL para arquivos de mesmo nome", () => {
    const pages = buildManualPages({ ...base, files: [file("a.txt", "um"), file("a.txt", "dois")] });
    expect(new Set(pages.map((p) => p.url)).size).toBe(2);
  });

  it("rejeita extensão inválida, arquivo sem texto e excesso de limite", () => {
    expect(() => buildManualPages({ ...base, files: [file("a.pdf", "x")] })).toThrow(/apenas arquivos HTML/);
    expect(() => buildManualPages({ ...base, files: [file("a.html", "<html><body></body></html>")] })).toThrow(/não há texto/);
    expect(() => buildManualPages({ ...base, files: [{ name: "a.txt", content: "x", size: MAX_MANUAL_BYTES + 1 }] })).toThrow(/4 MB/);
    expect(() => buildManualPages({ ...base, files: Array.from({ length: MAX_MANUAL_FILES + 1 }, (_, i) => file(`${i}.txt`, "x")) })).toThrow(/no máximo/);
  });
});

describe("rebaseManualUrl", () => {
  it("troca o link mantendo o nome do arquivo", () => {
    expect(rebaseManualUrl(link, link, "https://novo.com/a")).toBe("https://novo.com/a");
    expect(rebaseManualUrl(`${link}#a.txt`, link, "https://novo.com/a")).toBe("https://novo.com/a#a.txt");
  });
});
