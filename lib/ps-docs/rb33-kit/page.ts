import { RB33_CSS } from "../rb33-styles"
import { EDITOR_EDIT_CSS, EDITOR_SCRIPT, editorActionsHtml } from "../standalone-editor"
import type { StyleConfig } from "../types"
import { esc } from "./html"
import { boldHtml, stripBold } from "./bold"

/** One block of the sidebar index; `title` separates documents when the page has several. */
export interface Rb33TocGroup {
  title?: string
  links: { id: string; label: string }[]
}

export interface Rb33PageInput {
  /** Browser tab title. */
  title: string
  /** Top bar heading and the thin line beside it. */
  heading: string
  subheading: string
  /** Identifies the document, so saved edits don't leak into another one. */
  docKey: string
  toc: Rb33TocGroup[]
  /** Already rendered in the "class" skin. */
  blocks: string[]
  style: StyleConfig
}

/** The standalone `.html` page of every documentation: RB-33 design-system CSS, sidebar index,
 *  read-only text with an "Editar textos" mode and print CSS. */
export function rb33Page({ title, heading, subheading, docKey, toc, blocks, style }: Rb33PageInput): string {
  const index = toc
    .map(
      (g) =>
        `${g.title ? `<div class="toc-group">${esc(stripBold(g.title))}</div>` : ""}${g.links.map((l) => `<a href="#${esc(l.id)}">${esc(stripBold(l.label))}</a>`).join("")}`
    )
    .join("")
  const fontFamilies = [...new Set([style.titleFont, style.bodyFont])].filter((f) => !/arial|times|calibri/i.test(f))
  const fontLink = fontFamilies.length
    ? `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?${fontFamilies.map((f) => `family=${encodeURIComponent(f)}:wght@400;500;600;700`).join("&")}&display=swap">`
    : ""
  const override = `:root{--rb-font-family:'${style.bodyFont}',"Segoe UI",system-ui,sans-serif;--color-text:${style.textColor};} .doc h1{color:${style.title1Color};} .etapa h2{color:${style.title2Color};} .etapa h3.step-name,.step-block > .step-name,.item-title{color:${style.title3Color};} .doc h1{font-family:'${style.titleFont}',sans-serif;} .etapa pre{white-space:pre-wrap;}`

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(stripBold(title))}</title>
${fontLink}
<style>${RB33_CSS}
${override}
${EDITOR_EDIT_CSS}</style>
</head>
<body data-doc="${esc(docKey)}">
<header class="topbar">
  <div class="brand"><div class="brand-text"><h1>${esc(stripBold(heading))}<span class="brand-thin">${esc(stripBold(subheading))}</span></h1><span class="sub">Gerado em ${esc(new Date().toLocaleString("pt-BR"))}</span></div></div>
  <div class="topbar-actions">
    ${editorActionsHtml({ btn: "btn", primary: "btn-primary", status: "notes-saved" })}
  </div>
</header>
<div class="layout">
  <aside class="sidebar"><nav class="toc">${index}</nav></aside>
  <main class="doc" data-editable-root spellcheck="true">${blocks.map((b) => `<div class="process-block">${boldHtml(b)}</div>`).join("")}</main>
</div>
<script>${EDITOR_SCRIPT}</script>
</body>
</html>`
}
