// The document as the RB-33 standalone page: what the PDF export prints.

import { boldHtml } from "@/lib/ps-docs/rb33-kit/bold";
import { esc, rb33Code, rb33Ctx, rb33Heading, rb33Section, rb33Title } from "@/lib/ps-docs/rb33-kit/html";
import { rb33Page } from "@/lib/ps-docs/rb33-kit/page";
import { DEFAULT_STYLE, type CodeStyle } from "@/lib/ps-docs/types";
import type { CodeLang } from "@/lib/ps-docs/code-highlight";
import { isSafeHref, type DocNode } from "./document";
import { isHeaderRow, plainText, tableGrid } from "./export-shared";

const CODE_LANGS: CodeLang[] = ["javascript", "css", "html", "sql", "json"];

/** `images`: data: URL of each image, keyed by the node's `src` (the print frame can't wait on the API). */
export function buildDocumentHtml(title: string, category: string, doc: DocNode, images: Map<string, string>, codeStyle: CodeStyle = "claro"): string {
  const c = rb33Ctx("class", DEFAULT_STYLE, codeStyle);
  // `**` typed by hand stays as typed: the RB-33 page turns it into bold, so it is kept apart.
  const text = (value: string) => esc(value).replace(/\*/g, "&#42;");

  const inline = (nodes: DocNode[] | undefined): string =>
    (nodes ?? [])
      .map((node) => {
        if (node.type === "hardBreak") return "<br>";
        if (node.type !== "text") return "";
        return (node.marks ?? []).reduce((html, mark) => {
          if (mark.type === "bold") return `<strong>${html}</strong>`;
          if (mark.type === "italic") return `<em>${html}</em>`;
          if (mark.type === "underline") return `<u>${html}</u>`;
          if (mark.type === "strike") return `<s>${html}</s>`;
          if (mark.type === "code") return `<code>${html}</code>`;
          if (mark.type === "highlight") return `<mark>${html}</mark>`;
          if (mark.type === "link" && isSafeHref(mark.attrs?.href)) return `<a href="${esc(mark.attrs.href)}">${html}</a>`;
          return html;
        }, text(node.text ?? ""));
      })
      .join("");

  const align = (node: DocNode) => (["center", "right", "justify"].includes(String(node.attrs?.textAlign)) ? ` style="text-align:${node.attrs!.textAlign}"` : "");
  const children = (node: DocNode): string => (node.content ?? []).map(block).join("");

  const block = (node: DocNode): string => {
    switch (node.type) {
      case "heading": {
        const level = Number(node.attrs?.level) || 1;
        if (level === 1) return rb33Heading(c, plainText(node));
        const tag = level === 2 ? "h3" : "h4";
        return `<${tag} class="${level === 2 ? "step-name" : "item-title"}"${align(node)}>${inline(node.content)}</${tag}>`;
      }
      case "paragraph":
        return `<p${align(node)}>${inline(node.content) || "&nbsp;"}</p>`;
      case "bulletList":
        return `<ul>${children(node)}</ul>`;
      case "orderedList":
        return `<ol start="${Number(node.attrs?.start) || 1}" style="padding-left:24px">${children(node)}</ol>`;
      case "listItem":
        return `<li>${children(node)}</li>`;
      case "blockquote":
        return `<blockquote style="margin:6px 0;padding-left:12px;border-left:3px solid var(--color-border)">${children(node)}</blockquote>`;
      case "codeBlock": {
        const language = String(node.attrs?.language ?? "") as CodeLang;
        return rb33Code(c, plainText(node), CODE_LANGS.includes(language) ? language : "sql").replace(/\*/g, "&#42;");
      }
      case "image": {
        const src = images.get(String(node.attrs?.src));
        if (!src) return "";
        const width = Number(node.attrs?.width);
        const side = node.attrs?.align === "center" ? "margin:8px auto" : node.attrs?.align === "right" ? "margin:8px 0 8px auto" : "margin:8px 0";
        const caption = String(node.attrs?.alt ?? "").trim();
        return `<img src="${esc(src)}" alt="${esc(caption)}" style="display:block;max-width:100%;height:auto;break-inside:avoid;${side}${width ? `;width:${width}%` : ""}">${caption ? `<p class="fonte-dados" style="margin:0 0 12px">${text(caption)}</p>` : ""}`;
      }
      case "table": {
        const grid = tableGrid(node);
        const header = grid.length > 0 && isHeaderRow(grid[0]);
        const row = (cells: (typeof grid)[number], tag: "th" | "td") => `<tr>${cells.map((cell) => `<${tag}>${cell.node ? children(cell.node) : ""}</${tag}>`).join("")}</tr>`;
        return `<table class="actions-table">${header ? `<thead>${row(grid[0], "th")}</thead>` : ""}<tbody>${grid.slice(header ? 1 : 0).map((cells) => row(cells, "td")).join("")}</tbody></table>`;
      }
      case "horizontalRule":
        return "<hr>";
      default:
        return children(node);
    }
  };

  const body = `<div class="section-body">${children(doc)}</div>`;
  return rb33Page({
    title,
    heading: title,
    subheading: category,
    docKey: `data-source-${title}`,
    toc: [],
    blocks: [boldHtml(rb33Title(c, title, category)) + rb33Section(c, "documento", body)],
    style: DEFAULT_STYLE,
  });
}
