// Rich-text document of a `DOCUMENT` data source: the editor's JSON, its limits and its validation.
// Pure and client-safe (editor, server and exporters share it).

export interface DocMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface DocNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  marks?: DocMark[];
  text?: string;
}

/** Serialized JSON limit (images are separate files, only their address is in the document). */
export const MAX_DOCUMENT_CHARS = 1_000_000;
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const MAX_DEPTH = 40;

export const EMPTY_DOCUMENT: DocNode = { type: "doc", content: [{ type: "paragraph" }] };

export const documentPath = (dataSourceId: string) => `/totvs/data-sources/${dataSourceId}/document`;
export const imagePath = (dataSourceId: string, imageId: string) => `/api/data-sources/${dataSourceId}/images/${imageId}`;

/** The image id when `src` is an image of this source, otherwise null. */
export function imageIdFromSrc(src: unknown, dataSourceId: string): string | null {
  if (typeof src !== "string") return null;
  const prefix = imagePath(dataSourceId, "");
  const id = src.startsWith(prefix) ? src.slice(prefix.length) : "";
  return /^[A-Za-z0-9-]{1,64}$/.test(id) ? id : null;
}

const NODES = new Set([
  "doc", "paragraph", "heading", "text", "bulletList", "orderedList", "listItem", "blockquote", "codeBlock",
  "horizontalRule", "hardBreak", "image", "table", "tableRow", "tableCell", "tableHeader",
]);
const MARKS = new Set(["bold", "italic", "underline", "strike", "code", "link", "textStyle", "highlight"]);
const ALIGNS = new Set(["left", "center", "right", "justify"]);
const COLOR = /^(#[0-9a-fA-F]{3,8}|rgba?\(\s*[\d.,%\s]+\))$/;
/** Image widths the editor offers, in percent of the page. */
export const IMAGE_WIDTHS = [25, 50, 75, 100];

export function isSafeHref(href: unknown): href is string {
  return typeof href === "string" && /^(https?:\/\/|mailto:|\/(?!\/)|#)/i.test(href.trim());
}

const color = (value: unknown) => (typeof value === "string" && COLOR.test(value.trim()) ? value.trim() : null);
const int = (value: unknown, min: number, max: number) =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : null;
const str = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : null);

function cleanMark(mark: DocMark): DocMark | null {
  if (!mark || !MARKS.has(mark.type)) return null;
  const attrs = mark.attrs ?? {};
  if (mark.type === "link") return isSafeHref(attrs.href) ? { type: "link", attrs: { href: attrs.href.trim() } } : null;
  if (mark.type === "textStyle") return color(attrs.color) ? { type: "textStyle", attrs: { color: color(attrs.color) } } : null;
  if (mark.type === "highlight") return { type: "highlight", attrs: { color: color(attrs.color) } };
  return { type: mark.type };
}

function cleanAttrs(node: DocNode, dataSourceId: string): Record<string, unknown> | undefined {
  const attrs = node.attrs ?? {};
  const textAlign = ALIGNS.has(attrs.textAlign as string) ? attrs.textAlign : null;
  switch (node.type) {
    case "paragraph":
      return { textAlign };
    case "heading":
      return { textAlign, level: int(attrs.level, 1, 6) ?? 1 };
    case "orderedList":
      return { start: int(attrs.start, 0, 100_000) ?? 1 };
    case "codeBlock":
      return { language: str(attrs.language, 30) };
    case "image": {
      if (!imageIdFromSrc(attrs.src, dataSourceId)) throw new Error("O documento tem uma imagem que não pertence a esta fonte. Anexe-a novamente.");
      const width = IMAGE_WIDTHS.includes(attrs.width as number) ? attrs.width : null;
      const align = ALIGNS.has(attrs.align as string) ? attrs.align : null;
      return { src: attrs.src, alt: str(attrs.alt, 500), width, align };
    }
    case "tableCell":
    case "tableHeader": {
      const colwidth = Array.isArray(attrs.colwidth) && attrs.colwidth.every((w) => int(w, 1, 5000) !== null) ? attrs.colwidth : null;
      return { colspan: int(attrs.colspan, 1, 100) ?? 1, rowspan: int(attrs.rowspan, 1, 1000) ?? 1, colwidth };
    }
    default:
      return undefined;
  }
}

/**
 * Rebuilds the document keeping only known nodes, marks and attributes, so nothing the editor can't
 * produce is ever stored (and later rendered). Throws on an invalid document or a foreign image.
 */
export function sanitizeDocument(input: unknown, dataSourceId: string): DocNode {
  const visit = (node: unknown, depth: number): DocNode => {
    const n = node as DocNode;
    if (!n || typeof n !== "object" || !NODES.has(n.type) || depth > MAX_DEPTH) throw new Error("Documento inválido");
    if (n.type === "text") {
      if (typeof n.text !== "string" || !n.text) throw new Error("Documento inválido");
      const marks = (Array.isArray(n.marks) ? n.marks : []).map(cleanMark).filter((m): m is DocMark => !!m);
      return marks.length ? { type: "text", text: n.text, marks } : { type: "text", text: n.text };
    }
    const attrs = cleanAttrs(n, dataSourceId);
    const content = Array.isArray(n.content) ? n.content.map((child) => visit(child, depth + 1)) : undefined;
    return { type: n.type, ...(attrs ? { attrs } : {}), ...(content?.length ? { content } : {}) };
  };

  if ((JSON.stringify(input) ?? "").length > MAX_DOCUMENT_CHARS) throw new Error("Documento muito grande. Divida-o em mais de uma fonte.");
  const doc = visit(input, 0);
  if (doc.type !== "doc") throw new Error("Documento inválido");
  return doc;
}

export function walkDocument(node: DocNode, visit: (node: DocNode) => void): void {
  visit(node);
  node.content?.forEach((child) => walkDocument(child, visit));
}

/** Ids of the images of this source placed in the document, in reading order, without repeats. */
export function documentImageIds(doc: DocNode, dataSourceId: string): string[] {
  const ids = new Set<string>();
  walkDocument(doc, (node) => {
    const id = node.type === "image" ? imageIdFromSrc(node.attrs?.src, dataSourceId) : null;
    if (id) ids.add(id);
  });
  return [...ids];
}
