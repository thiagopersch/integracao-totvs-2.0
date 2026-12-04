import { RB33_SECTION, buildRb33Doc, isGrupoOculto, type Rb33AcaoLinha, type Rb33Doc, type Rb33Entrada, type Rb33Etapa, type Rb33Item } from "./rb33-format";
import { esc, rb33Code, rb33Ctx, rb33Fragment, rb33Heading, rb33Label, rb33Notes, rb33Title, type Rb33Ctx } from "./rb33-kit/html";
import { rb33Page } from "./rb33-kit/page";
import { DEFAULT_DOC_OPTIONS, type DocOptions, type DocumentacaoPS, type StyleConfig } from "./types";

/** HTML for the "Resumido (RB-33)" model. One markup tree, two skins:
 *  - "inline": the on-screen preview and the "Copiar para Google Docs" payload.
 *  - "class": the standalone `.html` export (`rb33-kit/page.ts`). */

function itemHtml(item: Rb33Item, c: Rb33Ctx): string {
  const tag = item.tag ? `<span${c.a(/^Oculto/.test(item.tag) ? "tagHidden" : "tag")}>${esc(item.tag)}</span>` : "";
  // The class skin adds the " *" via CSS (`.field-required::after`); inline needs it in the text.
  const nome = item.obrigatorio
    ? c.skin === "class"
      ? `<span class="field-required">${esc(item.nome)}</span>`
      : `<strong>${esc(item.nome)}</strong><span${c.a("required")}> *</span>`
    : c.skin === "inline"
      ? `<strong>${esc(item.nome)}</strong>`
      : `<span>${esc(item.nome)}</span>`;
  const cond = item.cond ? `<span${c.a("cond")}> — ${esc(item.cond)}</span>` : "";
  const notas = item.notas
    .map((n) => `<span${c.a("note")}>${esc(n.texto)}</span>${n.codigo ? rb33Code(c, n.codigo, "javascript") : ""}`)
    .join("");
  return `<li${c.skin === "inline" ? c.a("li") : ""}>${tag}${nome}${cond}${notas}</li>`;
}

function entradaHtml(e: Rb33Entrada, c: Rb33Ctx): string {
  if (!isGrupoOculto(e)) return itemHtml(e, c);
  const ul = c.skin === "inline" ? c.a("ul") : "";
  const title = `<div${c.a("hiddenTitle")}>${esc(e.titulo)}</div>`;
  const meta = `<div${c.a("hiddenMeta")}>Identificado por: ${esc(e.motivo)}${e.cond ? ` · agrupamento ${esc(e.cond)}` : ""}</div>`;
  const list = e.itens.length > 0 ? `<ul${ul}>${e.itens.map((i) => itemHtml(i, c)).join("")}</ul>` : `<p${c.a("muted")}>Agrupamento sem campos.</p>`;
  return `<li${c.skin === "inline" ? ` style="list-style:none;margin-left:-22px;"` : ` class="hidden-group-item"`}><div${c.a("hiddenGroup")}>${title}${meta}${list}</div></li>`;
}

function acaoRowHtml(l: Rb33AcaoLinha, c: Rb33Ctx): string {
  const td = c.skin === "inline" ? c.a("td") : "";
  const desc = [l.titulo ? `<b>${esc(l.titulo)}</b>` : "", l.descricao ? esc(l.descricao) : "", l.queryCode ? `<span${c.a("queryCode")}>(${esc(l.queryCode)})</span>` : ""].filter(Boolean).join(" ");
  const logica = l.logica ? `<td${td}>${esc(l.logica)}</td>` : `<td${c.a("tdMuted")}>—</td>`;
  return `<tr><td${td}>${esc(l.tipo)}</td><td${td}>${desc}</td>${logica}</tr>`;
}

function etapaHtml(e: Rb33Etapa, c: Rb33Ctx, docKey: string): string {
  const textBlock = (text: string) => (c.skin === "class" ? `<div class="text-block section-body">${esc(text)}</div>` : `<p${c.a("body")}>${esc(text)}</p>`);

  const passos = e.passos
    .map((p) => {
      const fonte = p.fonteDados ? `<div${c.a("fonte")}>Fonte de dados do passo: ${esc(p.fonteDados)}</div>` : "";
      const itens = p.itens.length > 0 ? `<ul${c.skin === "inline" ? c.a("ul") : ""}>${p.itens.map((i) => entradaHtml(i, c)).join("")}</ul>` : `<p${c.a("muted")}>Nenhum campo neste passo.</p>`;
      const name = `<div${c.a("stepName")}>Passo: ${esc(p.nome)}</div>`;
      return c.skin === "class" ? `<div class="step-block">${name}${fonte}${itens}</div>` : `${name}${fonte}${itens}`;
    })
    .join("");

  const feedbacks =
    e.feedbacks.length > 0
      ? e.feedbacks.map((f) => `<p${c.a("fb")}><span${c.a("fbLabel")}>${esc(f.rotulo)}</span>${esc(f.texto)}</p>`).join("")
      : `<p${c.a("muted")}>Nenhum feedback configurado.</p>`;

  const head = `<thead><tr>${RB33_SECTION.colunas.map((h) => `<th${c.skin === "inline" ? c.a("th") : ""}>${h}</th>`).join("")}</tr></thead>`;
  const botoes =
    e.botoes.length > 0
      ? e.botoes
          .map((b) => {
            const title = `<div${c.a("btnTitle")}>${esc(b.titulo)}${b.cond ? `<span${c.a("btnCond")}> — botão ${esc(b.cond)}</span>` : ""}</div>`;
            const table = `<table${c.a("table")}>${head}<tbody>${b.linhas.map((l) => acaoRowHtml(l, c)).join("")}</tbody></table>`;
            return c.skin === "class" ? `<li>${title}${table}</li>` : `${title}${table}`;
          })
          .join("")
      : "";
  const acoesBody = botoes ? (c.skin === "class" ? `<ul class="actions-list">${botoes}</ul>` : botoes) : `<p${c.a("muted")}>${RB33_SECTION.semAcoes}</p>`;

  const acoesLabel =
    c.skin === "class"
      ? `<div class="section-label">${RB33_SECTION.acoes}<span class="auto-flag">— ${esc(RB33_SECTION.acoesHint)}</span></div>`
      : `<p${c.a("label")}>${RB33_SECTION.acoes}</p>`;

  const label = (t: string) => rb33Label(c, t);
  const h2 = rb33Heading(c, `Etapa: ${e.nome}`);
  const idLinha = e.idLinha ? `<div${c.a("internalId")}>${esc(e.idLinha)}</div>` : "";
  const fonte = e.fonteDados ? `<div${c.a("fonte")}>Fonte de dados da etapa: ${esc(e.fonteDados)}</div>` : "";
  const notas = rb33Notes(c, RB33_SECTION.notas);

  const inner = [
    h2,
    idLinha,
    fonte,
    label(RB33_SECTION.logica),
    textBlock(e.logica.join("\n")),
    label(RB33_SECTION.descricao),
    textBlock(e.descricao),
    label(RB33_SECTION.passos),
    c.skin === "class" ? `<div class="section-body">${passos}</div>` : passos,
    label(RB33_SECTION.feedbacks),
    c.skin === "class" ? `<div class="section-body">${feedbacks}</div>` : feedbacks,
    acoesLabel,
    acoesBody,
    notas,
  ].join("");
  return c.skin === "class" ? `<section class="etapa" id="${esc(`${docKey}-${e.anchor}`)}">${inner}</section>` : inner;
}

function docHtml(d: Rb33Doc, c: Rb33Ctx, docKey: string): string {
  const etapas = d.etapas.length > 0 ? d.etapas.map((e) => etapaHtml(e, c, docKey)).join("") : `<p${c.a("muted")}>Nenhuma etapa ativa encontrada.</p>`;
  return `${rb33Title(c, d.titulo, d.subtitulo)}${etapas}`;
}

/** Preview + Google Docs fragment of one process. */
export function renderRb33Fragment(doc: DocumentacaoPS, style: StyleConfig, opts: DocOptions = DEFAULT_DOC_OPTIONS): string {
  return rb33Fragment(style, docHtml(buildRb33Doc(doc, opts), rb33Ctx("inline", style, opts.estiloCodigo), "doc"));
}

/** Full, self-contained `.html` page for one process or a whole portal (several processes, the
 *  index grouped by process). */
export function renderRb33StandaloneHtml(docs: DocumentacaoPS[], style: StyleConfig, opts: DocOptions = DEFAULT_DOC_OPTIONS, pageTitle?: string): string {
  const c = rb33Ctx("class", style, opts.estiloCodigo);
  const built = docs.map((d) => ({ rb: buildRb33Doc(d, opts), key: `ps${d.idPs}` }));
  const single = built.length === 1 ? built[0].rb.titulo : undefined;
  return rb33Page({
    title: pageTitle ?? (single ? `${single} — Documentação técnica` : "Documentação técnica"),
    heading: single ?? "Documentação técnica",
    subheading: "Documentação técnica",
    docKey: built.map((b) => b.key).join("-"),
    toc: built.map(({ rb, key }) => ({ title: single ? undefined : rb.titulo, links: rb.etapas.map((e) => ({ id: `${key}-${e.anchor}`, label: e.nome })) })),
    blocks: built.map(({ rb, key }) => docHtml(rb, c, key)),
    style,
  });
}
