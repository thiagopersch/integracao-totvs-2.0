/**
 * Demand texts are written in markdown; a spreadsheet cell shows it literally. This turns the title
 * marks (`## Título`) and bold marks (`**texto**`) into Google Sheets rich text: the marks are
 * removed and those pieces are shown in bold. Everything else is kept as typed.
 */

export interface TextFormatRun {
  /** Position (UTF-16 units, as in a JS string) where the format starts; it runs until the next one. */
  startIndex: number;
  /** Empty = back to the cell's own format. */
  format: { bold?: true };
}

export interface RichText {
  text: string;
  runs: TextFormatRun[];
}

export type Segment = { text: string; bold: boolean };

/** "## Título", up to six #, followed by a space (so "##temp" in SQL stays as it is). */
const HEADING = /^ {0,3}#{1,6}[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
const FENCE = /^ {0,3}(```|~~~)/;
/** Inline code (kept literally), then ***bold italic***, **bold** and __bold__ (not inside words). */
const INLINE = /(`+)[\s\S]*?\1|\*\*\*(?=\S)(.*?\S)\*\*\*|\*\*(?=\S)(.*?\S)\*\*|(?<![\p{L}\p{N}_])__(?=\S)(.*?\S)__(?![\p{L}\p{N}_])/gu;

export function inlineSegments(line: string, bold: boolean): Segment[] {
  const segments: Segment[] = [];
  let last = 0;
  for (const match of line.matchAll(INLINE)) {
    const [whole, code, boldItalic, asterisks, underscores] = match;
    segments.push({ text: line.slice(last, match.index), bold });
    if (code) segments.push({ text: whole, bold });
    else segments.push(...inlineSegments(boldItalic ?? asterisks ?? underscores, true));
    last = match.index + whole.length;
  }
  segments.push({ text: line.slice(last), bold });
  return segments;
}

export function markdownToRichText(markdown: string): RichText {
  const segments: Segment[] = [];
  let fenced = false;
  markdown
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .forEach((line, index) => {
      if (index > 0) segments.push({ text: "\n", bold: false });
      const fence = FENCE.test(line);
      if (fence) fenced = !fenced;
      if (fence || fenced) return void segments.push({ text: line, bold: false });
      const heading = line.match(HEADING);
      segments.push(...inlineSegments(heading ? heading[1] : line, !!heading));
    });

  let text = "";
  let bold = false;
  const runs: TextFormatRun[] = [];
  for (const segment of segments) {
    if (!segment.text) continue;
    if (segment.bold !== bold) {
      bold = segment.bold;
      runs.push({ startIndex: text.length, format: bold ? { bold: true } : {} });
    }
    text += segment.text;
  }
  return { text, runs };
}
