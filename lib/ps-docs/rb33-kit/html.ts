import { codeBlockHtml, type CodeLang } from "../code-highlight"
import type { CodeStyle, StyleConfig } from "../types"

/** The RB-33 look, shared by every documentation. One markup tree, two skins:
 *  - "inline": every style inline — the on-screen preview and the "Copiar para Google Docs"
 *    payload (a pasted fragment keeps no stylesheet).
 *  - "class": the RB-33 reference classes (`rb33-styles.ts`) — the standalone `.html` export. */

export type Rb33Skin = "inline" | "class"

export function esc(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
}

const TEAL_DEEP = "#004f4f"
const TEAL_BORDER = "#005c5c"
const TEAL_SOFT = "#e2fffe"
const MUTED = "#505353"
const BORDER = "#e1e3e2"
const REQUIRED = "#7e0007"
const AMBER_BG = "#ffede2"
const AMBER_BORDER = "#ffba3d"
const AMBER_TEXT = "#904d00"

export function rb33InlineStyles(style: StyleConfig) {
  const font = `font-family:'${style.bodyFont}',sans-serif;`
  return {
    h1: `font-family:'${style.titleFont}',sans-serif;color:${style.titleColor};font-size:24pt;font-weight:700;margin:0 0 4pt;`,
    subtitle: `font-family:monospace;color:${MUTED};font-size:9.5pt;margin:0 0 18pt;`,
    h2: `${font}color:${style.stageColor};font-size:15pt;font-weight:600;margin:26pt 0 2pt;`,
    internalId: `font-family:monospace;color:${MUTED};font-size:9pt;margin:0 0 12pt;`,
    label: `${font}color:${TEAL_DEEP};font-size:10.5pt;font-weight:700;text-transform:uppercase;letter-spacing:.06em;border-left:3px solid ${TEAL_BORDER};padding-left:8px;margin:16pt 0 6pt;`,
    body: `${font}color:${style.bodyColor};font-size:11pt;line-height:1.55;margin:0 0 4pt;white-space:pre-line;`,
    fonte: `font-family:monospace;color:${MUTED};font-size:9pt;margin:0 0 8pt;`,
    stepName: `${font}color:${style.bodyColor};font-size:11.5pt;font-weight:700;margin:10pt 0 4pt;`,
    /** A component/field heading under a passo (Detalhado and portal). */
    itemTitle: `${font}color:${style.bodyColor};font-size:11pt;font-weight:700;border-top:1px solid ${BORDER};padding-top:8pt;margin:12pt 0 4pt;`,
    /** A property group of a component/field ("Identificação", "Básico"…). */
    subLabel: `${font}color:${MUTED};font-size:9pt;font-weight:700;text-transform:uppercase;letter-spacing:.05em;margin:8pt 0 2pt;`,
    ul: `margin:2px 0 8px 0;padding-left:22px;list-style-type:disc;`,
    li: `${font}color:${style.bodyColor};font-size:11pt;line-height:1.55;margin-bottom:4px;`,
    tag: `display:inline-block;font-size:8pt;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:${TEAL_DEEP};background:${TEAL_SOFT};padding:1px 6px;border-radius:999px;margin-right:6px;`,
    required: `color:${REQUIRED};font-weight:700;`,
    cond: `font-style:italic;color:${MUTED};`,
    note: `display:block;font-size:9.5pt;color:${MUTED};line-height:1.45;margin:1px 0;`,
    code: `display:block;font-family:monospace;font-size:9pt;white-space:pre-wrap;background:#eff1f0;padding:6px 8px;margin:2px 0 6px;`,
    fb: `${font}color:${style.bodyColor};font-size:11pt;line-height:1.55;margin:0 0 6pt;white-space:pre-line;`,
    fbLabel: `font-weight:700;`,
    btnTitle: `${font}color:${style.bodyColor};font-size:11pt;font-weight:600;margin:12pt 0 4pt;`,
    btnCond: `font-style:italic;color:${MUTED};font-size:9.5pt;font-weight:400;`,
    table: `border-collapse:collapse;width:100%;margin:0 0 8pt;${font}font-size:10pt;`,
    th: `border:1px solid ${BORDER};background:#eff1f0;color:#2e3131;text-align:left;padding:6px 8px;font-size:9pt;text-transform:uppercase;letter-spacing:.04em;`,
    td: `border:1px solid ${BORDER};padding:6px 8px;vertical-align:top;color:${style.bodyColor};white-space:pre-line;`,
    tdMuted: `border:1px solid ${BORDER};padding:6px 8px;vertical-align:top;color:${MUTED};`,
    queryCode: `font-family:monospace;font-size:9pt;color:${TEAL_DEEP};`,
    muted: `color:${MUTED};font-style:italic;${font}font-size:11pt;`,
    hiddenGroup: `background:${AMBER_BG};border-left:4px solid ${AMBER_BORDER};padding:8px 12px;margin:6px 0 10px;`,
    hiddenTitle: `${font}color:${AMBER_TEXT};font-size:11pt;font-weight:700;margin:0 0 2px;`,
    hiddenMeta: `${font}color:${AMBER_TEXT};font-size:9.5pt;margin:0 0 4px;`,
    tagHidden: `display:inline-block;font-size:8pt;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:${AMBER_TEXT};background:#ffdcc2;padding:1px 6px;border-radius:999px;margin-right:6px;`,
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
  `<div style="font-family:'${style.bodyFont}',sans-serif;">${inner}</div>`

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
export function rb33Code(c: Rb33Ctx, code: string, lang: CodeLang): string {
  return c.codeStyle === "escuro" ? codeBlockHtml(code, lang) : `<code${c.a("code")}>${esc(code)}</code>`
}
