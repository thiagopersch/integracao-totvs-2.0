import { fromHtml } from "hast-util-from-html";
import { select, selectAll } from "hast-util-select";

type Root = ReturnType<typeof fromHtml>;
type Node = Root | Root["children"][number];

/** One page of a data source's stored snapshot. */
export interface DocPage {
  url: string;
  title: string;
  text: string;
}

export interface ExtractedPage {
  title: string;
  text: string;
  /** Absolute http(s) links found in the main content, fragments removed. */
  links: string[];
}

const NOISE = "script,style,noscript,svg,iframe,form,nav,footer,aside,button,.aui-sidebar,#breadcrumb-section,.page-metadata,#comments-section,.comment-container,.confluence-information-macro-icon";
const ROOTS = ["#main-content", ".wiki-content", "main", "article", "[role=main]", "body"];

function toAbsolute(href: string, base: string): string | null {
  try {
    const url = new URL(href, base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

function rawText(node: Node): string {
  if (node.type === "text") return node.value;
  return "children" in node ? node.children.map(rawText).join("") : "";
}

/** Same text, with the line breaks and markers that keep the page's structure readable. */
function readableText(node: Node): string {
  if (node.type === "text") return node.value;
  if (!("children" in node)) return "";
  return node.children.map((child) => (child.type === "element" ? block(child.tagName, readableText(child)) : readableText(child))).join("");
}

function block(tag: string, inner: string): string {
  if (tag === "br") return "\n";
  if (/^h[1-6]$/.test(tag)) return `\n\n${"#".repeat(Number(tag[1]))} ${inner}\n`;
  if (tag === "li") return `\n- ${inner}`;
  if (tag === "td" || tag === "th") return `${inner} | `;
  if (tag === "tr") return `${inner}\n`;
  if (["p", "div", "pre", "blockquote", "table", "ul", "ol", "section"].includes(tag)) return `\n${inner}\n`;
  return inner;
}

/** Drops the matched elements (and everything inside them) from the tree. */
function prune(node: Node, noise: Set<Node>) {
  if (!("children" in node)) return;
  node.children = node.children.filter((child) => !noise.has(child));
  node.children.forEach((child) => prune(child, noise));
}

/**
 * HTML → plain text for the model. Prefers the Confluence/TDN content container, drops navigation
 * and scripts, and keeps headings, list items, table rows and code blocks as readable lines.
 */
export function extractPage(html: string, baseUrl: string): ExtractedPage {
  const tree = fromHtml(html);
  const textOf = (selector: string) => {
    const found = select(selector, tree);
    return found ? rawText(found).trim() : "";
  };

  const title = textOf("#title-text") || textOf("h1") || textOf("title") || baseUrl;

  prune(tree, new Set<Node>(selectAll(NOISE, tree)));

  let root: Node = select("body", tree) ?? tree;
  for (const selector of ROOTS) {
    const found = select(selector, tree);
    if (found && rawText(found).trim().length > 0) {
      root = found;
      break;
    }
  }

  const links = new Set<string>();
  for (const anchor of selectAll("a[href]", root)) {
    const abs = toAbsolute(String(anchor.properties.href ?? ""), baseUrl);
    if (abs) links.add(abs);
  }

  const text = readableText(root)
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.replace(/[ \t ]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { title, text, links: [...links] };
}
