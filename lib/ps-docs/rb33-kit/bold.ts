import { inlineSegments, type Segment } from "../../sheet-rich-text"

/** Markdown bold (`**texto**`) in documentation texts — typed by the AI or in the source system —
 *  shown as real bold instead of the marks. */

export function boldSegments(text: string): Segment[] {
  return text
    .split("\n")
    .flatMap((line, i) => [...(i ? [{ text: "\n", bold: false }] : []), ...inlineSegments(line, false)])
    .filter((s) => s.text)
}

/** The text without the marks, for places that are already highlighted or can't hold a tag. */
export const stripBold = (text: string): string =>
  boldSegments(text)
    .map((s) => s.text)
    .join("")

/** `<strong>` in the text of already escaped HTML; `<code>` and `<pre>` stay as written. */
export function boldHtml(html: string): string {
  let literal = 0
  return html
    .split(/(<[^>]*>)/)
    .map((part, i) => {
      if (i % 2) {
        const tag = /^<(\/?)(?:code|pre|script|style)[\s>]/i.exec(part)
        if (tag) literal += tag[1] ? -1 : 1
        return part
      }
      if (literal > 0) return part
      return boldSegments(part)
        .map((s) => (s.bold ? `<strong>${s.text}</strong>` : s.text))
        .join("")
    })
    .join("")
}
