import { codeBlockHtml, type CodeLang } from "../code-highlight"
import { cleanCode } from "../docs-code-block"
import { boldHtml } from "./bold"
import type { CodeStyle, StyleConfig } from "../types"
import { RB33_COLOR, RB33_MONO, RB33_PX, pt } from "./tokens"

/** The RB-33 look, shared by every documentation. One markup tree, two skins:
 *  - "inline": every style inline — the on-screen preview and the "Copiar para Google Docs"
 *    payload (a pasted fragment keeps no stylesheet).
 *  - "class": the RB-33 reference classes (`rb33-styles.ts`) — the standalone `.html` export. */

export type Rb33Skin = "inline" | "class"

export function esc(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
}

export function rb33InlineStyles(style: StyleConfig) {
  const c = RB33_COLOR
  const px = RB33_PX
  const font = `font-family:'${style.bodyFont}',sans-serif;`
  const mono = `font-family:${RB33_MONO};`
  const text = `${font}color:${style.textColor};font-size:${pt(px.body)};line-height:1.65;`
  const tag = `display:inline-block;font-size:${pt(px.tag)};font-weight:500;text-transform:uppercase;letter-spacing:.04em;padding:1px 6px;border-radius:999px;margin-right:6px;`
  const cell = `border:1px solid ${c.border};padding:6px 8px;vertical-align:top;`
  return {
    h1: `font-family:'${style.titleFont}',sans-serif;color:${style.title1Color};font-size:${pt(px.h1)};font-weight:700;margin:0 0 4pt;`,
    subtitle: `${mono}color:${c.muted};font-size:${pt(px.subtitle)};margin:0 0 21pt;`,
    h2: `${font}color:${style.title2Color};font-size:${pt(px.h2)};font-weight:500;margin:26pt 0 3pt;`,
    internalId: `${mono}color:${c.muted};font-size:${pt(px.internalId)};border-bottom:1px solid ${c.border};padding-bottom:15pt;margin:0 0 16pt;`,
    label: `${font}color:${c.tealDeep};font-size:${pt(px.label)};font-weight:500;text-transform:uppercase;letter-spacing:.08em;border-left:3px solid ${c.tealBorder};padding-left:8px;margin:19pt 0 7pt;`,
    body: `${text}margin:0 0 3pt;white-space:pre-line;`,
    fonte: `${mono}color:${c.muted};font-size:${pt(px.fonte)};margin:0 0 8pt;`,
    stepName: `${font}color:${style.title3Color};font-size:${pt(px.stepName)};font-weight:500;margin:18pt 0 6pt;`,
    /** A component/field heading under a passo (Detalhado and portal). */
    itemTitle: `${font}color:${style.title3Color};font-size:${pt(px.itemTitle)};font-weight:500;border-top:1px solid ${c.border};padding-top:9pt;margin:14pt 0 5pt;`,
    /** A property group of a component/field ("Identificação", "Básico"…). */
    subLabel: `${font}color:${c.muted};font-size:${pt(px.subLabel)};font-weight:500;text-transform:uppercase;letter-spacing:.05em;margin:8pt 0 3pt;`,
    ul: `margin:5px 0 8px 0;padding-left:24px;list-style-type:disc;`,
    li: `${text}margin-bottom:5px;`,
    tag: `${tag}color:${c.tealDeep};background:${c.tealSoft};`,
    required: `color:${c.required};font-weight:700;`,
    cond: `font-style:italic;color:${c.muted};font-size:${pt(px.cond)};`,
    note: `display:block;font-size:${pt(px.note)};color:${c.muted};line-height:1.5;margin:1px 0;`,
    code: `display:block;${mono}font-size:${pt(px.code)};color:${c.text};white-space:pre-wrap;background:${c.surfaceAlt};border-radius:4px;padding:8px 10px;margin:4px 0 6px;`,
    fb: `${text}margin:0 0 7pt;white-space:pre-line;`,
    fbLabel: `font-weight:500;`,
    btnTitle: `${font}color:${style.textColor};font-size:${pt(px.btnTitle)};font-weight:500;margin:11pt 0 5pt;`,
    btnCond: `font-style:italic;color:${c.muted};font-size:${pt(px.btnCond)};font-weight:400;`,
    table: `border-collapse:collapse;width:100%;margin:3pt 0 8pt;${font}font-size:${pt(px.table)};`,
    th: `${cell}background:${c.surfaceAlt};color:${c.textSecondary};text-align:left;font-weight:500;font-size:${pt(px.th)};text-transform:uppercase;letter-spacing:.04em;`,
    td: `${cell}color:${style.textColor};white-space:pre-line;`,
    tdMuted: `${cell}color:${c.muted};`,
    queryCode: `${mono}font-size:${pt(px.queryCode)};color:${c.tealDeep};`,
    muted: `color:${c.muted};font-style:italic;${font}font-size:${pt(px.body)};`,
    hiddenGroup: `background:${c.amberBg};border:1px solid ${c.amberTag};border-left:4px solid ${c.amberBorder};border-radius:8px;padding:10px 14px;margin:8px 0 12px;`,
    hiddenTitle: `${font}color:${c.amberText};font-size:${pt(px.body)};font-weight:500;margin:0 0 2px;`,
    hiddenMeta: `${font}color:${c.amberText};font-size:${pt(px.meta)};margin:0 0 6px;`,
    tagHidden: `${tag}color:${c.amberText};background:${c.amberTag};`,
  }
}

export type Rb33StyleKey = keyof ReturnType<typeof rb33InlineStyles>

/** Maps each role to the RB-33 class for the "class" skin. */
const CLASS_OF: Partial<Record<Rb33StyleKey, string>> = {
  subtitle: "subtitle",
  internalId: "internal-id",
  label: "section-label",
  body: "section-body",
  fonte: "fonte-dados",
  stepName: "step-name",
  itemTitle: "item-title",
  subLabel: "sub-label",
  tag: "tag",
  required: "field-required",
  cond: "field-cond",
  note: "field-note",
  code: "script-code",
  fb: "feedback-item",
  fbLabel: "fb-label",
  btnTitle: "action-btn-title",
  btnCond: "action-cond",
  table: "actions-table",
  tdMuted: "muted-cell",
  queryCode: "query-code",
  muted: "section-body hint",
  hiddenGroup: "hidden-group",
  hiddenTitle: "hidden-group-title",
  hiddenMeta: "hidden-group-meta",
  tagHidden: "tag tag-hidden",
}

export interface Rb33Ctx {
  skin: Rb33Skin
  style: StyleConfig
  codeStyle: CodeStyle
  /** The ` style="…"` or ` class="…"` attribute of a role, depending on the skin. */
  a: (key: Rb33StyleKey, extra?: string) => string
}

export function rb33Ctx(skin: Rb33Skin, style: StyleConfig, codeStyle: CodeStyle = "claro"): Rb33Ctx {
  const s = rb33InlineStyles(style)
  return {
    skin,
    style,
    codeStyle,
    a: (key, extra) => {
      if (skin === "inline") return ` style="${s[key]}"`
      const cls = [CLASS_OF[key], extra].filter(Boolean).join(" ")
      return cls ? ` class="${cls}"` : ""
    },
  }
}

/** Preview/clipboard wrapper: sets the body font for whatever has no style of its own. */
export const rb33Fragment = (style: StyleConfig, inner: string) =>
  `<div style="font-family:'${style.bodyFont}',sans-serif;">${boldHtml(inner)}</div>`

export const rb33Title = (c: Rb33Ctx, title: string, subtitle?: string) =>
  `<h1${c.skin === "inline" ? c.a("h1") : ""}>${esc(title)}</h1>${subtitle ? `<div${c.a("subtitle")}>${esc(subtitle)}</div>` : ""}`

export const rb33Heading = (c: Rb33Ctx, text: string) => `<h2${c.skin === "inline" ? c.a("h2") : ""}>${esc(text)}</h2>`

/** A card per etapa/section on the standalone page; the preview just stacks the content. */
export const rb33Section = (c: Rb33Ctx, id: string, inner: string) =>
  c.skin === "class" ? `<section class="etapa" id="${esc(id)}">${inner}</section>` : inner

/** Teal eyebrow label. `tag` keeps a real heading where the document outline needs one. */
export const rb33Label = (c: Rb33Ctx, text: string, tag: "p" | "div" | "h4" = c.skin === "class" ? "div" : "p") =>
  `<${tag}${c.a("label")}>${esc(text)}</${tag}>`

/** "Anotações" area — standalone page only; hidden while empty and not editing. */
export const rb33Notes = (c: Rb33Ctx, title: string) =>
  c.skin === "class"
    ? `<div class="notes-section">${rb33Label(c, title)}<div class="notes-block section-body" data-placeholder="Anote aqui observações, pendências ou decisões sobre esta etapa…"></div></div>`
    : ""

/** "claro" is the RB-33 block; "escuro" is the syntax-highlighted one. */
export function rb33Code(c: Rb33Ctx, source: string, lang: CodeLang): string {
  const code = cleanCode(source)
  return c.codeStyle === "escuro" ? codeBlockHtml(code, lang) : `<code data-lang="${lang}"${c.a("code")}>${esc(code)}</code>`
}
