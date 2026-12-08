import { toast } from "@/lib/toast";
import { RB33_MONO } from "./rb33-kit/tokens";

/** "Copiar para Google Docs": the preview HTML, adapted to what Docs keeps on paste. Docs ignores
 *  `text-transform` and `white-space`, and drops the background of blocks — so the text is
 *  upper-cased, line breaks become `<br>` and boxes become one-cell tables. */

interface Element {
  tag: string;
  attrs: string;
  inner: string;
}

/** Rewrites every element whose attributes match, pairing open/close tags of the same name. */
function mapElements(html: string, match: (tag: string, attrs: string) => boolean, map: (el: Element) => string): string {
  const open = /<([a-z][a-z0-9]*)(\s[^>]*)?>/g;
  let out = "";
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = open.exec(html))) {
    const [whole, tag, attrs = ""] = m;
    if (!match(tag, attrs)) continue;
    const pair = new RegExp(`<(/?)${tag}(?=[\\s>])[^>]*>`, "g");
    pair.lastIndex = m.index + whole.length;
    let depth = 1;
    let close: RegExpExecArray | null;
    while ((close = pair.exec(html))) {
      depth += close[1] ? -1 : 1;
      if (depth === 0) break;
    }
    if (!close) continue;
    const inner = mapElements(html.slice(m.index + whole.length, close.index), match, map);
    out += html.slice(last, m.index) + map({ tag, attrs, inner });
    last = open.lastIndex = close.index + close[0].length;
  }
  return out + html.slice(last);
}

/** Applies `fn` to the text only, leaving tags and entities untouched. */
const mapText = (html: string, fn: (text: string) => string) =>
  html
    .split(/(<[^>]*>|&[#a-z0-9]+;)/gi)
    .map((part, i) => (i % 2 ? part : fn(part)))
    .join("");

const element = ({ tag, attrs, inner }: Element) => `<${tag}${attrs}>${inner}</${tag}>`;
const styleOf = (attrs: string) => /style="([^"]*)"/.exec(attrs)?.[1] ?? "";
const breaks = (html: string) => mapText(html, (t) => t.replace(/\n/g, "<br>"));
const keepIndent = (html: string) => mapText(html, (t) => t.replace(/ {2}/g, "  ").replace(/\t/g, "    ").replace(/\n/g, "<br>"));

const DOCS_MONO = "font-family:'Roboto Mono';";

const box = (cellStyle: string, content: string) =>
  `<table style="border-collapse:collapse;width:100%;margin:4pt 0 8pt;"><tbody><tr><td style="${cellStyle}">${content}</td></tr></tbody></table>`;

export function toDocsHtml(source: string): string {
  let html = source.replace(/var\(--font-jetbrains-mono\),/g, "").replace(/font-family:monospace;/g, `font-family:${RB33_MONO};`);

  html = mapElements(
    html,
    (_, attrs) => styleOf(attrs).includes("text-transform:uppercase"),
    (el) => element({ ...el, inner: mapText(el.inner, (t) => t.toLocaleUpperCase("pt-BR")) })
  );

  // Code blocks: the dark `<pre>` and the light `<code style="display:block…">`.
  html = mapElements(
    html,
    (tag, attrs) => tag === "pre" || (tag === "code" && styleOf(attrs).startsWith("display:block")),
    ({ tag, attrs, inner }) => {
      // `white-space` goes: kept next to the `<br>`s, Docs pastes every line twice.
      const style = styleOf(attrs).replace(/white-space:[^;]*;/g, "").replace(/font-family:[^;]*;/, DOCS_MONO);
      const body = keepIndent(tag === "pre" ? inner.replace(/<\/?code[^>]*>/g, "") : inner).replace(/<span style="/g, `<span style="${DOCS_MONO}`);
      return box(`${style.replace(/display:block;|margin:[^;]*;/g, "")}border:1px solid ${/border:1px solid (#\w+)/.exec(style)?.[1] ?? "#e1e3e2"};`, `<span style="${style.replace(/(display|margin|padding|border[a-z-]*|background):[^;]*;/g, "")}">${body}</span>`);
    }
  );

  html = mapElements(
    html,
    (tag, attrs) => tag === "div" && styleOf(attrs).includes("border-left:4px solid"),
    ({ attrs, inner }) => box(styleOf(attrs).replace(/margin:[^;]*;|border-radius:[^;]*;/g, ""), inner)
  );

  return mapElements(
    html,
    (_, attrs) => /white-space:pre-(line|wrap)/.test(styleOf(attrs)),
    (el) => element({ ...el, inner: breaks(el.inner) })
  );
}

export async function copyForGoogleDocs(html: string, plain: string): Promise<void> {
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/html": new Blob([toDocsHtml(html)], { type: "text/html" }),
        "text/plain": new Blob([plain], { type: "text/plain" }),
      }),
    ]);
    toast.success("Copiado — cole diretamente no Google Docs");
  } catch {
    toast.error("Não foi possível copiar para a área de transferência");
  }
}
