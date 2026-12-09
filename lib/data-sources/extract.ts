import { load, type Cheerio } from "cheerio";

type AnyNode = import("domhandler").AnyNode;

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

/**
 * HTML → plain text for the model. Prefers the Confluence/TDN content container, drops navigation
 * and scripts, and keeps headings, list items, table rows and code blocks as readable lines.
 */
export function extractPage(html: string, baseUrl: string): ExtractedPage {
  const $ = load(html);

  const title =
    $("#title-text").first().text().trim() ||
    $("h1").first().text().trim() ||
    $("title").first().text().trim() ||
    baseUrl;

  $(NOISE).remove();

  let root: Cheerio<AnyNode> = $("body");
  for (const selector of ROOTS) {
    const found = $(selector).first();
    if (found.length && found.text().trim().length > 0) {
      root = found;
      break;
    }
  }

  const links = new Set<string>();
  root.find("a[href]").each((_, el) => {
    const abs = toAbsolute($(el).attr("href") ?? "", baseUrl);
    if (abs) links.add(abs);
  });

  root.find("br").replaceWith("\n");
  root.find("h1,h2,h3,h4,h5,h6").each((_, el) => {
    const level = Number(el.tagName.slice(1));
    $(el).prepend(`\n\n${"#".repeat(level)} `).append("\n");
  });
  root.find("li").prepend("\n- ");
  root.find("td,th").append(" | ");
  root.find("tr").append("\n");
  root.find("p,div,pre,blockquote,table,ul,ol,section").prepend("\n").append("\n");

  const text = root
    .text()
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.replace(/[ \t ]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { title, text, links: [...links] };
}
