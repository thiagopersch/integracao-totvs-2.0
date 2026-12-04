import { buildTrilhaRow } from "./logic-trail-format";
import { RB33_SECTION } from "./rb33-format";
import { esc, rb33Ctx, rb33Fragment, rb33Heading, rb33Label, rb33Notes, rb33Section, rb33Title, type Rb33Ctx } from "./rb33-kit/html";
import { rb33Page } from "./rb33-kit/page";
import { DEFAULT_STYLE, type LogicTrailDoc, type StyleConfig, type TrilhaEntry } from "./types";

/** HTML of the "Trilhas de lógica" documentation, in the RB-33 look (`rb33-kit`): "inline" for
 *  the preview and "Copiar para Google Docs", "class" for the standalone `.html`. Each trail is its
 *  own section: Início (breadcrumb) → Meio (regras+condição, ou a fonte de dados) → Fim (elemento). */

const title = (doc: LogicTrailDoc) => `Trilhas de lógica — ${doc.tituloPortal}`;
const subtitle = (doc: LogicTrailDoc) => (doc.idPs ? `selective_process_id ${doc.idPs}` : undefined);
const anchor = (doc: LogicTrailDoc, index: number) => `ps${doc.idPs}-trilha-${index + 1}`;

function trailHtml(entry: TrilhaEntry, id: string, c: Rb33Ctx): string {
  const row = buildTrilhaRow(entry);
  const liAttr = c.skin === "inline" ? c.a("li") : "";
  const list = (items: string[]) => `<ul${c.skin === "inline" ? c.a("ul") : ""}>${items.map((i) => `<li${liAttr}>${i}</li>`).join("")}</ul>`;
  const kv = (label: string, value: string) => `${esc(label)}: <strong>${esc(value)}</strong>`;

  const meio: string[] = [];
  if (row.acao !== undefined) {
    meio.push(kv("Ação", row.acao), kv("Condição", row.condicao ?? "não identificada"));
    const regras = (row.regras ?? []).map((r) => `${esc(r.campo)} → <strong>${esc(r.regra)}</strong>${r.valor !== undefined ? ` → <strong>${esc(r.valor)}</strong>` : ""}`);
    if (regras.length > 0) meio.push(`Regras:${list(regras)}`);
  } else {
    for (const l of row.meioLines) meio.push(kv(l.label, l.value));
    if (row.parametros && row.parametros.length > 0) meio.push(`Parâmetros:${list(row.parametros.map((p) => (p.detalhe ? kv(p.nome, p.detalhe) : esc(p.nome))))}`);
  }

  const content = [
    rb33Label(c, "Início", "h4"),
    `<p${c.a("body")}>${esc(row.breadcrumb)}</p>`,
    rb33Label(c, "Meio", "h4"),
    list(meio),
    rb33Label(c, "Fim", "h4"),
    `<p${c.a("body")}><strong>${esc(row.elemento)}</strong></p>`,
  ].join("");

  return rb33Section(c, id, [rb33Heading(c, row.tipoLabel), c.skin === "class" ? `<div class="section-body">${content}</div>` : content, rb33Notes(c, RB33_SECTION.notas)].join(""));
}

function docHtml(doc: LogicTrailDoc, c: Rb33Ctx): string {
  const body = doc.trilhas.length
    ? doc.trilhas.map((entry, i) => trailHtml(entry, anchor(doc, i), c)).join("")
    : `<p${c.a("muted")}>Nenhuma lógica de exibição/ação ou origem de dados identificada.</p>`;
  return `${rb33Title(c, title(doc), subtitle(doc))}${body}`;
}

/** Preview + "Copiar para Google Docs" payload. */
export function renderLogicTrailHtml(doc: LogicTrailDoc, style: StyleConfig = DEFAULT_STYLE): string {
  return rb33Fragment(style, docHtml(doc, rb33Ctx("inline", style)));
}

/** Full, self-contained `.html` page. */
export function renderLogicTrailStandaloneHtml(doc: LogicTrailDoc, style: StyleConfig = DEFAULT_STYLE): string {
  return rb33Page({
    title: title(doc),
    heading: doc.tituloPortal,
    subheading: "Trilhas de lógica",
    docKey: `trilhas-ps${doc.idPs}`,
    toc: [{ links: doc.trilhas.map((entry, i) => ({ id: anchor(doc, i), label: `${buildTrilhaRow(entry).tipoLabel}: ${buildTrilhaRow(entry).elemento}` })) }],
    blocks: [docHtml(doc, rb33Ctx("class", style))],
    style,
  });
}
