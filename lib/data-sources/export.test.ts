import { describe, expect, it } from "vitest";
import type { DocNode } from "./document";
import { buildDocumentDocx, imageSize } from "./export-docx";
import { buildDocumentHtml } from "./export-html";
import { tableGrid } from "./export-shared";

const p = (value: string, marks?: DocNode["marks"]): DocNode => ({ type: "paragraph", content: [{ type: "text", text: value, ...(marks ? { marks } : {}) }] });
const cell = (value: string, attrs?: Record<string, unknown>, type = "tableCell"): DocNode => ({ type, attrs, content: [p(value)] });
const row = (...content: DocNode[]): DocNode => ({ type: "tableRow", content });
const table: DocNode = { type: "table", content: [row(cell("A", undefined, "tableHeader"), cell("B", undefined, "tableHeader")), row(cell("junto", { colspan: 2 }))] };
const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));

const doc: DocNode = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Passos" }] },
    p("<script>alert(1)</script> **literal**", [{ type: "underline" }]),
    { type: "bulletList", content: [{ type: "listItem", content: [p("item")] }] },
    { type: "orderedList", attrs: { start: 2 }, content: [{ type: "listItem", content: [p("segundo")] }] },
    { type: "codeBlock", content: [{ type: "text", text: "SELECT * FROM GCOLIGADA" }] },
    { type: "image", attrs: { src: "/img/a", alt: "Tela", width: 50 } },
    table,
  ],
};

describe("exportação do documento", () => {
  it("abre as células mescladas na grade", () => {
    expect(tableGrid(table)[1].map((c) => c.node?.type ?? null)).toEqual(["tableCell", null]);
  });

  it("respeita a largura escolhida e nunca passa da página", () => {
    expect(imageSize({ width: 2000, height: 1000 }, null)).toEqual({ width: 600, height: 300 });
    expect(imageSize({ width: 100, height: 100 }, 50)).toEqual({ width: 300, height: 300 });
  });

  it("gera o HTML do RB-33 escapando o texto", () => {
    const html = buildDocumentHtml("Manual", "RM", doc, new Map([["/img/a", "data:image/png;base64,AA"]]));
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<strong>literal</strong>");
    expect(html).toContain("data:image/png;base64,AA");
    expect(html).toContain('<table class="actions-table">');
  });

  it("gera um .docx com imagem, listas e tabela", async () => {
    const blob = await buildDocumentDocx("Manual", doc, new Map([["/img/a", { data: PNG, type: "png", width: 1, height: 1 }]]), "escuro");
    expect(blob.size).toBeGreaterThan(2000);
  });
});
