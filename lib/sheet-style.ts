import type { WorkSheet } from "xlsx-js-style"
import { RB33_COLOR } from "./ps-docs/rb33-kit/tokens"

/** The RB-33 table look for spreadsheets: the browser `.xlsx` exports and the HTML that
 *  "Copiar para Google Sheets" puts on the clipboard. */

/** `xlsx` with cell styles, downloaded only when the user exports. */
export async function loadXlsx() {
  const lib = await import("xlsx-js-style")
  return lib.default ?? lib
}

const rgb = (color: string) => ({ rgb: color.slice(1).toUpperCase() })
const line = { style: "thin" as const, color: rgb(RB33_COLOR.border) }
const BORDER = { top: line, bottom: line, left: line, right: line }
const fill = (color: string) => ({ patternType: "solid" as const, fgColor: rgb(color) })
const columnName = (i: number): string => (i < 26 ? "" : columnName(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26))

/** Styles every cell of the used range in place: shaded upper-case header, borders, zebra, wrap.
 *  The range must start at A1, as `aoa_to_sheet`/`json_to_sheet` produce it. */
export function styleSheet(sheet: WorkSheet): WorkSheet {
  const end = /([A-Z]+)(\d+)$/.exec(sheet["!ref"] ?? "")
  if (!end) return sheet
  const columns = [...end[1]].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0)
  for (let r = 0; r < Number(end[2]); r++) {
    for (let c = 0; c < columns; c++) {
      const cell = (sheet[`${columnName(c)}${r + 1}`] ??= { t: "s", v: "" })
      const header = r === 0
      if (header && typeof cell.v === "string") cell.v = cell.v.toLocaleUpperCase("pt-BR")
      cell.s = {
        font: { bold: header, color: rgb(header ? RB33_COLOR.textSecondary : cell.l ? RB33_COLOR.tealDeep : RB33_COLOR.text), underline: !!cell.l },
        alignment: { vertical: "top", wrapText: true },
        border: BORDER,
        ...(header ? { fill: fill(RB33_COLOR.surfaceAlt) } : r % 2 === 0 ? { fill: fill(RB33_COLOR.zebra) } : {}),
      }
    }
  }
  return sheet
}

const escapeCell = (v: string | number) =>
  String(typeof v === "number" ? v.toLocaleString("pt-BR", { maximumFractionDigits: 2, useGrouping: false }) : v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\r?\n/g, '<br style="mso-data-placement:same-cell">')

/** The same table as HTML, for pasting into Google Sheets with its formatting. */
export function sheetHtml(headers: readonly string[], rows: (string | number)[][]): string {
  const cell = `border:1px solid ${RB33_COLOR.border};padding:4px 8px;vertical-align:top;`
  const head = headers
    .map((h) => `<th style="${cell}background-color:${RB33_COLOR.surfaceAlt};color:${RB33_COLOR.textSecondary};font-weight:bold;text-align:left;">${escapeCell(h.toLocaleUpperCase("pt-BR"))}</th>`)
    .join("")
  const body = rows
    .map((row, i) => `<tr>${row.map((v) => `<td style="${cell}color:${RB33_COLOR.text};${i % 2 ? `background-color:${RB33_COLOR.zebra};` : ""}">${escapeCell(v)}</td>`).join("")}</tr>`)
    .join("")
  return `<table style="border-collapse:collapse;"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`
}
