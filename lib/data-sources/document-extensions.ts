// The editor's schema, shared by the editor, the Word import and the exporters.

import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import { Color, TextStyle } from "@tiptap/extension-text-style";
import { TableKit } from "@tiptap/extension-table";

/** Block image with a width (percent of the page), an alignment and `alt` as its caption. */
const DocumentImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: (element) => Number(element.getAttribute("data-width")) || null,
        renderHTML: ({ width }) => (width ? { "data-width": width, style: `width:${width}%` } : {}),
      },
      align: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-align"),
        renderHTML: ({ align }) => (align ? { "data-align": align } : {}),
      },
    };
  },
});

export function documentExtensions() {
  return [
    StarterKit.configure({ link: { openOnClick: false, autolink: true } }),
    TextStyle,
    Color,
    Highlight.configure({ multicolor: true }),
    TextAlign.configure({ types: ["heading", "paragraph"] }),
    // data: URIs are accepted on paste/import only to be uploaded right after (see useImageAdoption).
    DocumentImage.configure({ allowBase64: true }),
    TableKit.configure({ table: { resizable: true } }),
  ];
}
