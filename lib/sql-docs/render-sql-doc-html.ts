import { esc, rb33Code, rb33Ctx, rb33Fragment, rb33Heading, rb33Label, rb33Notes, rb33Section, rb33Title, type Rb33Ctx } from "@/lib/ps-docs/rb33-kit/html";
import { rb33Page } from "@/lib/ps-docs/rb33-kit/page";
import { RB33_SECTION } from "@/lib/ps-docs/rb33-format";
import type { StyleConfig } from "@/lib/ps-docs/types";
import { DEFAULT_SQL_DOC_OPTIONS, entryHeading, type SqlDocEntry, type SqlDocOptions, type SqlDocument } from "./types";

/** HTML of the "Mapeamento de consultas" (RB-34) document, in the RB-33 look (`rb33-kit`):
 *  "inline" for the preview / Google Docs copy, "class" for the standalone `.html`. */

export function entryAnchor(e: SqlDocEntry, index: number): string {
  const base = (e.code || e.title || "consulta").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
  return `q${index + 1}-${base}`;
}

function entryHtml(e: SqlDocEntry, index: number, c: Rb33Ctx, opts: SqlDocOptions): string {
  const label = (t: string) => rb33Label(c, t);
  const inline = (key: "li" | "th" | "td") => (c.skin === "inline" ? c.a(key) : "");
  const ul = (items: string[]) => `<ul${c.skin === "inline" ? c.a("ul") : ""}>${items.map((i) => `<li${inline("li")}>${esc(i)}</li>`).join("")}</ul>`;
  const wrap = (html: string) => (c.skin === "class" ? `<div class="section-body">${html}</div>` : html);
  const table = (head: string[], rows: string[][]) =>
    `<table${c.a("table")}><thead><tr>${head.map((h) => `<th${inline("th")}>${h}</th>`).join("")}</tr></thead><tbody>${rows
      .map((r) => `<tr>${r.map((cell) => `<td${inline("td")}>${cell}</td>`).join("")}</tr>`)
      .join("")}</tbody></table>`;
  const mono = (text: string) => `<span${c.a("queryCode")}>${text}</span>`;

  const parts: string[] = [rb33Heading(c, entryHeading(e))];
  if (opts.includeSummary && e.summary) parts.push(`<p${c.a("muted")}>${esc(e.summary)}</p>`);
  parts.push(e.rules.length ? wrap(ul(e.rules)) : `<p${c.a("muted")}>Nenhuma regra registrada.</p>`);

  if (opts.includeTables) {
    if (e.parameters.length) parts.push(label("Parâmetros"), wrap(ul(e.parameters)));
    if (e.tables.length) {
      parts.push(
        label("Tabelas utilizadas"),
        table(
          ["Tabela", "Descrição", "Papel na consulta"],
          e.tables.map((t) => [mono(`${esc(t.name)}${t.alias ? ` (${esc(t.alias)})` : ""}`), esc(t.description ?? "—"), esc(t.role)])
        )
      );
    }
    if (e.fields.length) {
      parts.push(
        label("Campos utilizados"),
        table(
          ["Campo", "Descrição", "Uso"],
          e.fields.map((f) => [mono(esc(f.table ? `${f.table}.${f.column}` : f.column)), esc(f.description ?? "—"), esc(f.usage)])
        )
      );
    }
  }
  if (opts.includeSql && e.sql.trim()) parts.push(label("Sentença SQL"), rb33Code(c, e.sql.trim(), "sql"));

  parts.push(rb33Notes(c, RB33_SECTION.notas));
  return rb33Section(c, entryAnchor(e, index), parts.join(""));
}

function docHtml(doc: SqlDocument, c: Rb33Ctx, opts: SqlDocOptions): string {
  const body = doc.entries.length ? doc.entries.map((e, i) => entryHtml(e, i, c, opts)).join("") : `<p${c.a("muted")}>Nenhuma consulta documentada.</p>`;
  return `${rb33Title(c, doc.title, doc.subtitle)}${body}`;
}

/** Preview + "Copiar para Google Docs" payload. */
export function renderSqlDocFragment(doc: SqlDocument, style: StyleConfig, opts: SqlDocOptions = DEFAULT_SQL_DOC_OPTIONS): string {
  return rb33Fragment(style, docHtml(doc, rb33Ctx("inline", style, opts.estiloCodigo), opts));
}

/** Full, self-contained `.html` page. */
export function renderSqlDocStandaloneHtml(doc: SqlDocument, style: StyleConfig, opts: SqlDocOptions = DEFAULT_SQL_DOC_OPTIONS): string {
  return rb33Page({
    title: doc.title,
    heading: doc.title,
    subheading: doc.subtitle,
    docKey: `sql-${doc.entries.map((e) => e.code || e.id).join("-").slice(0, 80)}`,
    toc: [{ links: doc.entries.map((e, i) => ({ id: entryAnchor(e, i), label: entryHeading(e) })) }],
    blocks: [docHtml(doc, rb33Ctx("class", style, opts.estiloCodigo), opts)],
    style,
  });
}
