import { ExternalHyperlink, type Paragraph, type ParagraphChild, type Table } from "docx";
import { RB33_DOCX, RB33_SIZE, packRb33Docx, rb33DocxKit, type RunOptions } from "@/lib/ps-docs/rb33-kit/docx";
import { DEFAULT_STYLE, type CodeStyle } from "@/lib/ps-docs/types";
import type { CodeLang } from "@/lib/ps-docs/code-highlight";
import type { DocNode } from "./document";
import { isHeaderRow, plainText, tableGrid } from "./export-shared";

export interface ExportImage {
  data: Uint8Array;
  type: "png" | "jpg" | "gif";
  width: number;
  height: number;
}

/** Usable width of the default page, in pixels. */
const PAGE_WIDTH = 600;
const INDENT = 360;
const CODE_LANGS: CodeLang[] = ["javascript", "css", "html", "sql", "json"];

/** Width chosen in the editor, or the image's own size, never wider than the page. */
export function imageSize(image: { width: number; height: number }, percent: unknown): { width: number; height: number } {
  const width = typeof percent === "number" ? (PAGE_WIDTH * percent) / 100 : Math.min(image.width, PAGE_WIDTH);
  return { width: Math.round(width), height: Math.round((image.height * width) / Math.max(1, image.width)) };
}

/** .docx of a hand-written document, in the RB-33 look. `images` is keyed by the node's `src`. */
export async function buildDocumentDocx(
  title: string,
  doc: DocNode,
  images: Map<string, ExportImage>,
  codeStyle: CodeStyle = "claro",
): Promise<Blob> {
  const kit = rb33DocxKit(DEFAULT_STYLE, codeStyle);

  const inline = (nodes: DocNode[] | undefined, base: RunOptions = {}): ParagraphChild[] =>
    (nodes ?? []).flatMap((node): ParagraphChild[] => {
      if (node.type === "hardBreak") return kit.run("", { literal: true }, true);
      if (node.type !== "text") return [];
      const has = (type: string) => node.marks?.some((m) => m.type === type);
      const link = node.marks?.find((m) => m.type === "link")?.attrs?.href as string | undefined;
      const external = link && /^(https?:|mailto:)/i.test(link) ? link : undefined;
      const runs = kit.run(node.text ?? "", {
        ...base,
        literal: true,
        bold: base.bold || has("bold"),
        italics: base.italics || has("italic"),
        underline: has("underline") || !!external,
        strike: has("strike"),
        mono: has("code"),
        shade: has("highlight") ? "FEF08A" : undefined,
        color: external ? RB33_DOCX.tealDeep : base.color,
      });
      return external ? [new ExternalHyperlink({ link: external, children: runs })] : runs;
    });

  const imageRun = (node: DocNode): ParagraphChild[] => {
    const image = images.get(String(node.attrs?.src));
    if (!image) return [];
    const { width, height } = imageSize(image, node.attrs?.width);
    return [kit.image(image.data, image.type, width, height)];
  };

  /** A table cell holds runs only: its blocks become lines. */
  const cellRuns = (node: DocNode | null): ParagraphChild[] =>
    (node?.content ?? []).flatMap((block, i) => {
      const runs =
        block.type === "image" ? imageRun(block)
        : block.type === "paragraph" || block.type === "heading" ? inline(block.content, { size: RB33_SIZE.table })
        : kit.run(plainText(block), { size: RB33_SIZE.table, literal: true });
      return i ? [...kit.run("", { literal: true }, true), ...runs] : runs;
    });

  const out: (Paragraph | Table)[] = [kit.title(title)];

  const list = (node: DocNode, level: number) => {
    const ordered = node.type === "orderedList";
    const start = Number(node.attrs?.start) || 1;
    (node.content ?? []).forEach((item, i) => {
      (item.content ?? []).forEach((child, position) => {
        if (child.type === "bulletList" || child.type === "orderedList") list(child, level + 1);
        else if (child.type !== "paragraph") block(child, (level + 1) * INDENT);
        else if (position === 0 && !ordered) out.push(kit.bullet(inline(child.content), level, 40));
        else {
          const marker = position === 0 ? kit.run(`${start + i}. `, { literal: true }) : [];
          out.push(kit.rich([...marker, ...inline(child.content)], { indent: (level + 1) * INDENT }));
        }
      });
    });
  };

  const block = (node: DocNode, indent = 0) => {
    const align = (node.attrs?.textAlign ?? undefined) as "left" | "center" | "right" | "justify" | undefined;
    switch (node.type) {
      case "heading": {
        const level = Number(node.attrs?.level) || 1;
        const text = plainText(node);
        if (!text.trim()) break;
        out.push(level === 1 ? kit.h2(text) : kit.heading(text, level === 2 ? 3 : level === 3 ? 4 : 5));
        break;
      }
      case "paragraph":
        out.push(kit.rich(inline(node.content), { align, indent }));
        break;
      case "bulletList":
      case "orderedList":
        list(node, Math.round(indent / INDENT));
        break;
      case "blockquote":
        (node.content ?? []).forEach((child) => block(child, indent + INDENT));
        break;
      case "codeBlock": {
        const language = String(node.attrs?.language ?? "") as CodeLang;
        out.push(...kit.code(plainText(node), CODE_LANGS.includes(language) ? language : "sql", indent));
        break;
      }
      case "image": {
        const runs = imageRun(node);
        if (!runs.length) break;
        out.push(kit.rich(runs, { align: (node.attrs?.align ?? undefined) as "left" | "center" | "right" | undefined, indent }));
        const caption = String(node.attrs?.alt ?? "").trim();
        if (caption) out.push(kit.muted(caption));
        break;
      }
      case "table": {
        const grid = tableGrid(node);
        if (!grid.length) break;
        const header = isHeaderRow(grid[0]);
        out.push(kit.table(header ? grid[0].map((c) => plainText(c.node)) : [], grid.slice(header ? 1 : 0).map((row) => row.map((c) => cellRuns(c.node)))));
        out.push(kit.body(""));
        break;
      }
      case "horizontalRule":
        out.push(kit.muted("———"));
        break;
      default:
        (node.content ?? []).forEach((child) => block(child, indent));
    }
  };

  block(doc);
  return packRb33Docx(DEFAULT_STYLE, [out]);
}
