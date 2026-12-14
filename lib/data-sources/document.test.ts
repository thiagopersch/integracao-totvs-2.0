import { describe, expect, it } from "vitest";
import { documentImageIds, imageIdFromSrc, imagePath, sanitizeDocument, type DocNode } from "./document";
import { documentToText } from "./document-text";

const SOURCE = "s1";
const text = (value: string, marks?: DocNode["marks"]): DocNode => ({ type: "text", text: value, ...(marks ? { marks } : {}) });
const p = (...content: DocNode[]): DocNode => ({ type: "paragraph", content });
const doc = (...content: DocNode[]): DocNode => ({ type: "doc", content });
const image = (src: string, attrs: Record<string, unknown> = {}): DocNode => ({ type: "image", attrs: { src, ...attrs } });

describe("sanitizeDocument", () => {
  it("mantém o que o editor produz e descarta atributos desconhecidos", () => {
    const clean = sanitizeDocument(
      doc({ type: "heading", attrs: { level: 2, textAlign: "center", onclick: "x" }, content: [text("Título")] }),
      SOURCE,
    );
    expect(clean.content![0]).toEqual({ type: "heading", attrs: { level: 2, textAlign: "center" }, content: [text("Título")] });
  });

  it("remove link perigoso e cor que não é cor", () => {
    const clean = sanitizeDocument(
      doc(p(
        text("a", [{ type: "link", attrs: { href: "javascript:alert(1)" } }]),
        text("b", [{ type: "textStyle", attrs: { color: "red;background:url(//x)" } }]),
        text("c", [{ type: "link", attrs: { href: "https://tdn.totvs.com" } }, { type: "bold" }]),
      )),
      SOURCE,
    );
    const [a, b, c] = clean.content![0].content!;
    expect(a.marks).toBeUndefined();
    expect(b.marks).toBeUndefined();
    expect(c.marks).toEqual([{ type: "link", attrs: { href: "https://tdn.totvs.com" } }, { type: "bold" }]);
  });

  it.each([
    "https://evil.example/x.png",
    "data:image/png;base64,AAAA",
    imagePath("outra-fonte", "img1"),
    `${imagePath(SOURCE, "img1")}/../../x`,
  ])("recusa imagem que não é desta fonte (%s)", (src) => {
    expect(() => sanitizeDocument(doc(image(src)), SOURCE)).toThrow(/imagem/i);
  });

  it("recusa nó desconhecido e raiz que não é documento", () => {
    expect(() => sanitizeDocument(doc({ type: "iframe" }), SOURCE)).toThrow();
    expect(() => sanitizeDocument(p(text("x")), SOURCE)).toThrow();
    expect(() => sanitizeDocument(null, SOURCE)).toThrow();
  });
});

describe("documentImageIds", () => {
  it("lista cada imagem uma vez, mesmo dentro de tabela", () => {
    const cell: DocNode = { type: "tableCell", content: [image(imagePath(SOURCE, "b"))] };
    const content = doc(image(imagePath(SOURCE, "a")), { type: "table", content: [{ type: "tableRow", content: [cell] }] }, image(imagePath(SOURCE, "a")));
    expect(documentImageIds(content, SOURCE)).toEqual(["a", "b"]);
    expect(imageIdFromSrc("/x", SOURCE)).toBeNull();
  });
});

describe("documentToText", () => {
  it("escreve títulos, listas, tabelas e a descrição das imagens", () => {
    const row = (...values: string[]): DocNode => ({ type: "tableRow", content: values.map((v) => ({ type: "tableCell", content: [p(text(v))] })) });
    const content = doc(
      { type: "heading", attrs: { level: 1 }, content: [text("Matrícula")] },
      { type: "orderedList", attrs: { start: 1 }, content: [{ type: "listItem", content: [p(text("Abra o RM"))] }, { type: "listItem", content: [p(text("Salve"))] }] },
      { type: "table", content: [row("Campo", "CODCOLIGADA")] },
      image(imagePath(SOURCE, "a"), { alt: "Tela de matrícula" }),
      image(imagePath(SOURCE, "b")),
    );
    expect(documentToText(content, SOURCE, new Map([["a", "Botão Gravar"]]))).toBe(
      "# Matrícula\n\n1. Abra o RM\n2. Salve\n\nCampo | CODCOLIGADA\n\n[Imagem: Tela de matrícula]\nBotão Gravar",
    );
  });
});
