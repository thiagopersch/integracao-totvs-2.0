import type { Paragraph, Table } from "docx";
import { RB33_SIZE, RB33_DOCX, packRb33Docx, rb33DocxKit } from "@/lib/ps-docs/rb33-kit/docx";
import { RB33_SECTION } from "@/lib/ps-docs/rb33-format";
import type { StyleConfig } from "@/lib/ps-docs/types";
import { DEFAULT_SQL_DOC_OPTIONS, entryHeading, type SqlDocOptions, type SqlDocument } from "./types";

/** .docx of the "Mapeamento de consultas" document, in the RB-33 look (`rb33-kit`): title, mono
 *  subtitle, one H2 per query with bulleted rules. */

export async function buildSqlDocDocx(doc: SqlDocument, style: StyleConfig, opts: SqlDocOptions = DEFAULT_SQL_DOC_OPTIONS): Promise<Blob> {
  const kit = rb33DocxKit(style, opts.estiloCodigo);
  const { run, label } = kit;
  const bullet = (text: string) => kit.bullet([...run(text)]);
  const widths = [30, 45, 25];
  const table = (head: string[], rows: [string, string, string][]) =>
    kit.table(
      head,
      rows.map(([name, description, role]) => [[...run(name, { mono: true, size: RB33_SIZE.code, color: RB33_DOCX.tealDeep })], [...run(description, { size: RB33_SIZE.table })], [...run(role, { size: RB33_SIZE.table })]]),
      widths
    );

  const out: (Paragraph | Table)[] = [kit.title(doc.title)];
  if (doc.subtitle) out.push(kit.subtitle(doc.subtitle));

  for (const e of doc.entries) {
    out.push(kit.h2(entryHeading(e)));
    if (opts.includeSummary && e.summary) out.push(kit.muted(e.summary));
    if (e.rules.length === 0) out.push(kit.muted("Nenhuma regra registrada."));
    e.rules.forEach((r) => out.push(bullet(r)));

    if (opts.includeTables) {
      if (e.parameters.length) {
        out.push(label("Parâmetros"));
        e.parameters.forEach((p) => out.push(bullet(p)));
      }
      if (e.tables.length) {
        out.push(label("Tabelas utilizadas"));
        out.push(table(["Tabela", "Descrição", "Papel na consulta"], e.tables.map((t) => [`${t.name}${t.alias ? ` (${t.alias})` : ""}`, t.description ?? "—", t.role])));
      }
      if (e.fields.length) {
        out.push(label("Campos utilizados"));
        out.push(table(["Campo", "Descrição", "Uso"], e.fields.map((f) => [f.table ? `${f.table}.${f.column}` : f.column, f.description ?? "—", f.usage])));
      }
    }
    if (opts.includeSql && e.sql.trim()) {
      out.push(label("Sentença SQL"));
      out.push(...kit.code(e.sql.trim(), "sql"));
    }
    out.push(label(RB33_SECTION.notas), kit.body(" "));
  }

  return packRb33Docx(style, [out]);
}
