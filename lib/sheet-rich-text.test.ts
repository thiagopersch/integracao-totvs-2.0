import { describe, expect, it } from "vitest";
import { markdownToRichText } from "@/lib/sheet-rich-text";

/** The bold pieces of a result, as the sheet would show them. */
function boldParts({ text, runs }: ReturnType<typeof markdownToRichText>) {
  return runs.flatMap((run, i) => (run.format.bold ? [text.slice(run.startIndex, runs[i + 1]?.startIndex ?? text.length)] : []));
}

describe("markdownToRichText", () => {
  it("turns titles into bold lines, keeping the rest below", () => {
    const result = markdownToRichText(
      "## **Configuração de documentos**\n### Documentos obrigatórios\nAjuste na integração.\n### **Fluxo de matrícula**\nProcesso otimizado."
    );
    expect(result.text).toBe("Configuração de documentos\nDocumentos obrigatórios\nAjuste na integração.\nFluxo de matrícula\nProcesso otimizado.");
    expect(boldParts(result)).toEqual(["Configuração de documentos", "Documentos obrigatórios", "Fluxo de matrícula"]);
    expect(result.runs.at(-1)?.format).toEqual({});
  });

  it("shows bold text as bold, without the marks", () => {
    const result = markdownToRichText("Ajuste **urgente** na __ficha__ e ***geral***.");
    expect(result.text).toBe("Ajuste urgente na ficha e geral.");
    expect(boldParts(result)).toEqual(["urgente", "ficha", "geral"]);
  });

  it("bolds a text saved entirely in bold", () => {
    expect(markdownToRichText("**Status Report**")).toEqual({ text: "Status Report", runs: [{ startIndex: 0, format: { bold: true } }] });
  });

  it("leaves plain text, SQL and code untouched", () => {
    const sql = "Consulta ##temp e SELECT 2 ** 3\n```\n## comentário **x**\n```\nusa `**y**` e campo_x__y__";
    expect(markdownToRichText(sql)).toEqual({ text: sql, runs: [] });
  });

  it("normalizes Windows line breaks and ignores closing hashes", () => {
    const result = markdownToRichText("## Título ##\r\ntexto");
    expect(result.text).toBe("Título\ntexto");
    expect(boldParts(result)).toEqual(["Título"]);
  });
});
