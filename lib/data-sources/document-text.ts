// The document as plain text: what the AI assistant searches (stored as a DataSourcePage).

import { imageIdFromSrc, type DocNode } from "./document";

/** `descriptions`: AI transcription of each image, by image id. */
export function documentToText(doc: DocNode, dataSourceId: string, descriptions: Map<string, string> = new Map()): string {
  const inline = (node: DocNode): string => {
    if (node.type === "text") return node.text ?? "";
    if (node.type === "hardBreak") return "\n";
    return (node.content ?? []).map(inline).join("");
  };

  const image = (node: DocNode): string => {
    const caption = typeof node.attrs?.alt === "string" ? node.attrs.alt.trim() : "";
    const id = imageIdFromSrc(node.attrs?.src, dataSourceId);
    const description = id ? descriptions.get(id)?.trim() : "";
    if (!caption && !description) return "";
    return `[Imagem${caption ? `: ${caption}` : ""}]${description ? `\n${description}` : ""}`;
  };

  const block = (node: DocNode): string => {
    const children = node.content ?? [];
    switch (node.type) {
      case "heading":
        return `${"#".repeat(Number(node.attrs?.level) || 1)} ${inline(node)}`;
      case "paragraph":
      case "codeBlock":
        return inline(node);
      case "image":
        return image(node);
      case "bulletList":
      case "orderedList": {
        const start = Number(node.attrs?.start) || 1;
        return children
          .map((item, i) => `${node.type === "orderedList" ? `${start + i}.` : "-"} ${blocks(item.content, "\n")}`)
          .join("\n");
      }
      case "table":
        return children.map((row) => (row.content ?? []).map((cell) => blocks(cell.content, " ")).join(" | ")).join("\n");
      case "horizontalRule":
        return "";
      default:
        return blocks(children, "\n\n");
    }
  };

  const blocks = (nodes: DocNode[] | undefined, separator: string): string =>
    (nodes ?? []).map(block).filter((text) => text.trim()).join(separator);

  return block(doc).replace(/\n{3,}/g, "\n\n").trim();
}
