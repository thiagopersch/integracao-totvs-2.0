import {
  esc,
  rb33Code,
  rb33Ctx,
  rb33Fragment,
  rb33Heading,
  rb33Label,
  rb33Notes,
  rb33Section,
  rb33Title,
  type Rb33Ctx,
} from "@/lib/ps-docs/rb33-kit/html"
import { rb33Page } from "@/lib/ps-docs/rb33-kit/page"
import { RB33_SECTION } from "@/lib/ps-docs/rb33-format"
import type { CodeStyle, StyleConfig } from "@/lib/ps-docs/types"
import type { ClientReport, ReportBlock, ReportSection } from "./types"

/** HTML of the monthly report, in the RB-33 look: "inline" for the preview / Google Docs copy,
 *  "class" for the standalone `.html`. */

function blockHtml(block: ReportBlock, c: Rb33Ctx): string {
  const inline = (key: "li" | "th" | "td") => (c.skin === "inline" ? c.a(key) : "")
  const label = "label" in block && block.label ? rb33Label(c, block.label) : ""
  switch (block.kind) {
    case "text":
      return `<p${c.a("body")}>${esc(block.text)}</p>`
    case "list": {
      const list = `<ul${c.skin === "inline" ? c.a("ul") : ""}>${block.items.map((i) => `<li${inline("li")}>${esc(i)}</li>`).join("")}</ul>`
      return label + (c.skin === "class" ? `<div class="section-body">${list}</div>` : list)
    }
    case "table":
      return `${label}<table${c.a("table")}><thead><tr>${block.head.map((h) => `<th${inline("th")}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${block.rows
        .map((r) => `<tr>${r.map((cell) => `<td${inline("td")}>${esc(cell)}</td>`).join("")}</tr>`)
        .join("")}</tbody></table>`
    case "code":
      return label + rb33Code(c, block.code, block.lang)
  }
}

const sectionHtml = (section: ReportSection, c: Rb33Ctx) =>
  rb33Section(
    c,
    section.id,
    `${rb33Heading(c, section.title)}${section.blocks.map((b) => blockHtml(b, c)).join("")}${rb33Notes(c, RB33_SECTION.notas)}`
  )

const docHtml = (report: ClientReport, c: Rb33Ctx) =>
  `${rb33Title(c, report.title, report.subtitle)}${report.sections.map((s) => sectionHtml(s, c)).join("")}`

/** Preview + "Copiar para Google Docs" payload. */
export function renderClientReportFragment(report: ClientReport, style: StyleConfig, codeStyle: CodeStyle): string {
  return rb33Fragment(style, docHtml(report, rb33Ctx("inline", style, codeStyle)))
}

/** Full, self-contained `.html` page. */
export function renderClientReportStandaloneHtml(
  report: ClientReport,
  style: StyleConfig,
  codeStyle: CodeStyle
): string {
  return rb33Page({
    title: report.title,
    heading: report.title,
    subheading: report.subtitle,
    docKey: `client-report-${report.title}-${report.subtitle}`.slice(0, 120),
    toc: [{ links: report.sections.map((s) => ({ id: s.id, label: s.title })) }],
    blocks: [docHtml(report, rb33Ctx("class", style, codeStyle))],
    style,
  })
}

const cell = (value: string) => value.replace(/\|/g, "\\|").replace(/\n/g, " ")

function blockMarkdown(block: ReportBlock): string {
  const label = "label" in block && block.label ? `### ${block.label}\n\n` : ""
  switch (block.kind) {
    case "text":
      return block.text
    case "list":
      return label + block.items.map((i) => `- ${i}`).join("\n")
    case "table":
      return `${label}| ${block.head.join(" | ")} |\n| ${block.head.map(() => "---").join(" | ")} |\n${block.rows.map((r) => `| ${r.map(cell).join(" | ")} |`).join("\n")}`
    case "code":
      return `${label}\`\`\`${block.lang}\n${block.code}\n\`\`\``
  }
}

/** Plain-text side of the clipboard copy. */
export function clientReportToMarkdown(report: ClientReport): string {
  return (
    [
      `# ${report.title}`,
      report.subtitle,
      ...report.sections.flatMap((s) => [`## ${s.title}`, ...s.blocks.map(blockMarkdown)]),
    ].join("\n\n") + "\n"
  )
}
