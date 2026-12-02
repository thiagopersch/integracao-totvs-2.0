import { describe, expect, it } from "vitest";
import { MAX_PAGES, pageKey, pickChildLinks } from "./children";

const root = "https://tdn.totvs.com/display/public/framework/Home";

describe("pickChildLinks", () => {
  it("mantém só links da mesma origem e do mesmo prefixo de caminho", () => {
    const links = [
      "https://tdn.totvs.com/display/public/framework/Filha1",
      "https://tdn.totvs.com/display/public/outro/Filha2",
      "https://outro.com/display/public/framework/Filha3",
    ];
    expect(pickChildLinks(root, links)).toEqual(["https://tdn.totvs.com/display/public/framework/Filha1"]);
  });

  it("ignora a própria página, duplicados, arquivos e ações", () => {
    const links = [
      root,
      `${root}/`,
      "https://tdn.totvs.com/display/public/framework/Filha1",
      "https://tdn.totvs.com/display/public/framework/Filha1/",
      "https://tdn.totvs.com/display/public/framework/arquivo.pdf",
      "https://tdn.totvs.com/display/public/framework/Filha?sort=asc",
      "https://tdn.totvs.com/display/public/framework/login",
    ];
    expect(pickChildLinks(root, links)).toEqual(["https://tdn.totvs.com/display/public/framework/Filha1"]);
  });

  it("preserva o pageId do Confluence", () => {
    const viewRoot = "https://tdn.totvs.com/pages/viewpage.action?pageId=1";
    const out = pickChildLinks(viewRoot, ["https://tdn.totvs.com/pages/viewpage.action?pageId=2&x=1", viewRoot]);
    expect(out).toEqual(["https://tdn.totvs.com/pages/viewpage.action?pageId=2"]);
  });

  it("respeita o limite de páginas", () => {
    const links = Array.from({ length: 50 }, (_, i) => `https://tdn.totvs.com/display/public/framework/P${i}`);
    expect(pickChildLinks(root, links)).toHaveLength(MAX_PAGES - 1);
  });
});

describe("pageKey", () => {
  it("normaliza barra final e fragmento", () => {
    expect(pageKey("https://a.com/x/#y")).toBe("https://a.com/x");
  });
});
