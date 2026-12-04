/** Values of the standalone `.html` (`rb33-styles.ts`), the reference look of every output: the
 *  inline skin (preview, Google Docs), the `.docx` and the spreadsheets read them from here. */

export const RB33_COLOR = {
  text: "#191c1c",
  textSecondary: "#2e3131",
  muted: "#505353",
  tealDeep: "#004f4f",
  tealBorder: "#005c5c",
  tealSoft: "#e2fffe",
  border: "#e1e3e2",
  borderStrong: "#c5c7c6",
  surfaceAlt: "#eff1f0",
  zebra: "#f8faf9",
  required: "#7e0007",
  amberBg: "#ffede2",
  amberBorder: "#ffba3d",
  amberTag: "#ffdcc2",
  amberText: "#904d00",
} as const

/** Font sizes of the reference page, in CSS px. */
export const RB33_PX = {
  h1: 28,
  h2: 18,
  subtitle: 14,
  internalId: 12,
  label: 14,
  body: 15,
  stepName: 16,
  itemTitle: 15,
  subLabel: 12,
  note: 13,
  cond: 14,
  tag: 11,
  fonte: 13,
  btnTitle: 14,
  btnCond: 12,
  table: 13,
  th: 12,
  queryCode: 12.5,
  code: 12,
  meta: 12,
} as const

export const RB33_MONO = "Consolas,Menlo,monospace"

/** CSS px → pt (HTML) and → half-points (`.docx`). */
export const pt = (px: number) => `${Math.round(px * 75) / 100}pt`
export const halfPt = (px: number) => Math.round(px * 1.5)
