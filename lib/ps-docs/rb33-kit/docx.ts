import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  type ParagraphChild,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx"
import {
  CODE_BACKGROUND,
  CODE_BORDER,
  CODE_FONT,
  CODE_PLAIN_COLOR,
  themeFor,
  tokenLines,
  type CodeLang,
} from "../code-highlight"
import type { CodeStyle, StyleConfig } from "../types"
import { boldSegments, stripBold } from "./bold"
import { RB33_COLOR, RB33_PX, halfPt } from "./tokens"

/** The RB-33 look for `.docx`, shared by every documentation exporter. */

export const hex = (color: string) => color.replace("#", "")

const color = (key: keyof typeof RB33_COLOR) => hex(RB33_COLOR[key])

export const RB33_DOCX = {
  text: color("text"),
  textSecondary: color("textSecondary"),
  tealDeep: color("tealDeep"),
  tealBorder: color("tealBorder"),
  tealSoft: color("tealSoft"),
  muted: color("muted"),
  border: color("border"),
  headerFill: color("surfaceAlt"),
  zebra: color("zebra"),
  required: color("required"),
  amberBg: color("amberBg"),
  amberTag: color("amberTag"),
  amberText: color("amberText"),
  amberBorder: color("amberBorder"),
} as const

/** Half-points of the reference sizes. */
export const RB33_SIZE = Object.fromEntries(Object.entries(RB33_PX).map(([k, px]) => [k, halfPt(px)])) as Record<keyof typeof RB33_PX, number>

/** The reference `line-height: 1.65`, in 240ths of a line. */
const BODY_LINE = 396

export interface RunOptions {
  bold?: boolean
  italics?: boolean
  color?: string
  size?: number
  mono?: boolean
  shade?: string
  caps?: boolean
  underline?: boolean
  strike?: boolean
  /** Keep `**` as typed (hand-written documents mark bold themselves). */
  literal?: boolean
}

export type HeadingDepth = 3 | 4 | 5 | 6

const HEADING = {
  3: HeadingLevel.HEADING_3,
  4: HeadingLevel.HEADING_4,
  5: HeadingLevel.HEADING_5,
  6: HeadingLevel.HEADING_6,
} as const

export function rb33DocxKit(style: StyleConfig, codeStyle: CodeStyle = "claro") {
  const font = style.bodyFont

  const textRun = (text: string, o: RunOptions = {}, lineBreak = false) =>
    new TextRun({
      text,
      break: lineBreak ? 1 : undefined,
      bold: o.bold,
      italics: o.italics,
      allCaps: o.caps,
      underline: o.underline ? {} : undefined,
      strike: o.strike,
      font: o.mono ? "Consolas" : font,
      color: o.color ?? hex(style.textColor),
      size: o.size ?? RB33_SIZE.body,
      shading: o.shade ? { type: ShadingType.CLEAR, fill: o.shade, color: "auto" } : undefined,
    })

  /** One run per piece, so markdown bold shows as bold; mono (code) text is kept as written. */
  const run = (text: string, o: RunOptions = {}, lineBreak = false): TextRun[] => {
    const parts = o.mono || o.literal ? [] : boldSegments(text)
    if (parts.length === 0) return [textRun(text, o, lineBreak)]
    return parts.map((p, i) => textRun(p.text, p.bold ? { ...o, bold: true } : o, lineBreak && i === 0))
  }

  /** Multi-line text as one paragraph with line breaks. */
  const lines = (text: string, o: RunOptions = {}) => text.split("\n").flatMap((t, i) => run(t, o, i > 0))

  /** Amber tag: "Oculto", "desativada"… */
  const warnTag = (text: string) =>
    textRun(` ${text} `, { bold: true, size: RB33_SIZE.tag, color: RB33_DOCX.amberText, shade: RB33_DOCX.amberTag })

  const title = (text: string) =>
    new Paragraph({
      heading: HeadingLevel.TITLE,
      spacing: { after: 60 },
      children: [new TextRun({ text: stripBold(text), bold: true, font: style.titleFont, color: hex(style.title1Color), size: RB33_SIZE.h1 })],
    })

  const subtitle = (text: string) =>
    new Paragraph({ spacing: { after: 300 }, children: [...run(text, { mono: true, size: RB33_SIZE.subtitle, color: RB33_DOCX.muted })] })

  /** Etapa / main section heading. */
  const h2 = (text: string) =>
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 480, after: 40 },
      children: [new TextRun({ text: stripBold(text), bold: true, font, color: hex(style.title2Color), size: RB33_SIZE.h2 })],
    })

  /** Teal eyebrow with the left rule. */
  const label = (text: string) =>
    new Paragraph({
      spacing: { before: 260, after: 100 },
      border: { left: { style: BorderStyle.SINGLE, size: 18, color: RB33_DOCX.tealBorder, space: 6 } },
      children: [...run(text, { bold: true, caps: true, color: RB33_DOCX.tealDeep, size: RB33_SIZE.label })],
    })

  /** Passo (3) and component/field headings (4–6); `extra` goes after the text (badges). */
  const heading = (text: string, depth: HeadingDepth, extra: TextRun[] = []) =>
    new Paragraph({
      heading: HEADING[depth],
      spacing: { before: depth === 3 ? 160 : 200, after: 60 },
      border: depth > 3 ? { top: { style: BorderStyle.SINGLE, size: 4, color: RB33_DOCX.border, space: 6 } } : undefined,
      children: [...run(text, { bold: true, size: depth === 3 ? RB33_SIZE.stepName : RB33_SIZE.itemTitle, color: hex(style.title3Color) }), ...extra],
    })

  /** Property group of a component/field. */
  const subLabel = (text: string) =>
    new Paragraph({
      spacing: { before: 140, after: 60 },
      children: [...run(text, { bold: true, caps: true, size: RB33_SIZE.subLabel, color: RB33_DOCX.muted })],
    })

  /** Bold line that introduces a button/block. */
  const blockTitle = (text: string, extra: TextRun[] = []) =>
    new Paragraph({ spacing: { before: 160, after: 60 }, children: [...run(text, { bold: true }), ...extra] })

  const body = (text: string) => new Paragraph({ spacing: { after: 80, line: BODY_LINE }, children: lines(text) })
  const muted = (text: string) =>
    new Paragraph({ spacing: { after: 80 }, children: [...run(text, { italics: true, color: RB33_DOCX.muted })] })
  const mono = (text: string) =>
    new Paragraph({ spacing: { after: 100 }, children: [...run(text, { mono: true, size: RB33_SIZE.internalId, color: RB33_DOCX.muted })] })
  const bullet = (children: ParagraphChild[], level = 0, after = 80) =>
    new Paragraph({ bullet: { level }, spacing: { after, line: BODY_LINE }, children })

  /** Body paragraph from ready runs; `align`/`indent` (twips) as written by hand. */
  const rich = (children: ParagraphChild[], o: { align?: "left" | "center" | "right" | "justify"; indent?: number } = {}) =>
    new Paragraph({
      spacing: { after: 80, line: BODY_LINE },
      alignment: o.align === "justify" ? AlignmentType.JUSTIFIED : o.align,
      indent: o.indent ? { left: o.indent } : undefined,
      children,
    })

  /** `width`/`height` in pixels of the final size on the page. */
  const image = (data: Uint8Array, type: "png" | "jpg" | "gif", width: number, height: number) =>
    new ImageRun({ type, data, transformation: { width, height } })

  const cell = (children: ParagraphChild[], fill: string | undefined, width: number | undefined) =>
    new TableCell({
      width: width ? { size: width, type: WidthType.PERCENTAGE } : undefined,
      shading: fill ? { type: ShadingType.CLEAR, fill, color: "auto" } : undefined,
      margins: { top: 60, bottom: 60, left: 100, right: 100 },
      children: [new Paragraph({ children })],
    })

  const line = { style: BorderStyle.SINGLE, size: 4, color: RB33_DOCX.border }

  /** Header row shaded, zebra body. `widths` are percentages. */
  const table = (head: readonly string[], rows: ParagraphChild[][][], widths?: number[]) =>
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line },
      rows: [
        ...(head.length
          ? [
              new TableRow({
                tableHeader: true,
                children: head.map((h, i) =>
                  cell([...run(h, { bold: true, caps: true, size: RB33_SIZE.th, color: RB33_DOCX.textSecondary })], RB33_DOCX.headerFill, widths?.[i])
                ),
              }),
            ]
          : []),
        ...rows.map(
          (r, idx) =>
            new TableRow({ children: r.map((c, i) => cell(c, idx % 2 ? RB33_DOCX.zebra : undefined, widths?.[i])) })
        ),
      ],
    })

  /** The code block in the chosen look. `indent` is in twips. */
  function code(source: string, lang: CodeLang, indent = 0): Paragraph[] {
    if (codeStyle !== "escuro") {
      return [
        new Paragraph({
          indent: { left: indent },
          spacing: { after: 100 },
          shading: { type: ShadingType.CLEAR, fill: RB33_DOCX.headerFill, color: "auto" },
          children: lines(source, { mono: true, size: RB33_SIZE.code }),
        }),
      ]
    }
    const rows = tokenLines(source, lang)
    return rows.map(
      (tokens, i) =>
        new Paragraph({
          spacing: { before: i === 0 ? 60 : 0, after: i === rows.length - 1 ? 120 : 0, line: 264 },
          indent: { left: indent + 240 },
          shading: { fill: hex(CODE_BACKGROUND) },
          border: { left: { style: BorderStyle.SINGLE, size: 12, color: hex(CODE_BORDER), space: 6 } },
          children:
            tokens.length === 0
              ? [new TextRun({ text: " ", font: CODE_FONT, bold: true, size: 19, color: hex(CODE_PLAIN_COLOR) })]
              : tokens.map((t) => {
                  const th = themeFor(t.kind)
                  return new TextRun({
                    text: t.text,
                    font: CODE_FONT,
                    size: 19,
                    color: hex(th.color),
                    bold: true,
                    italics: th.italic,
                  })
                }),
        })
    )
  }

  return {
    run,
    lines,
    warnTag,
    title,
    subtitle,
    h2,
    label,
    heading,
    subLabel,
    blockTitle,
    body,
    muted,
    mono,
    bullet,
    rich,
    image,
    table,
    code,
  }
}

export type Rb33DocxKit = ReturnType<typeof rb33DocxKit>

/** One section per item of `sections` — each starts on a new page. */
export function packRb33Docx(style: StyleConfig, sections: (Paragraph | Table)[][]): Promise<Blob> {
  const document = new Document({
    styles: { default: { document: { run: { font: style.bodyFont, color: hex(style.textColor) } } } },
    sections: sections.map((children) => ({ children })),
  })
  return Packer.toBlob(document)
}
