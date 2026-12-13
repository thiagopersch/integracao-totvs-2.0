/**
 * The per-user primary color picked on Perfil (constants/theme-colors.ts of the web): the same
 * Tailwind shades and the same light/dark choice. "default" (or nothing) keeps the brand green.
 */

// [500, 700, 400, 950] of each palette.
const SHADES = {
  amber: ["#fe9a00", "#bb4d00", "#ffb900", "#461901"],
  blue: ["#2b7fff", "#1447e6", "#51a2ff", "#162456"],
  cyan: ["#00b8db", "#007595", "#00d3f2", "#053345"],
  emerald: ["#00bc7d", "#007a55", "#00d492", "#002c22"],
  fuchsia: ["#e12afb", "#a800b7", "#ed6aff", "#4b004f"],
  green: ["#00c950", "#008236", "#05df72", "#032e15"],
  indigo: ["#615fff", "#432dd7", "#7c86ff", "#1e1a4d"],
  lime: ["#7ccf00", "#497d00", "#9ae600", "#192e03"],
  orange: ["#ff6900", "#ca3500", "#ff8904", "#441306"],
  pink: ["#f6339a", "#c6005c", "#fb64b6", "#510424"],
  purple: ["#ad46ff", "#8200db", "#c27aff", "#3c0366"],
  red: ["#fb2c36", "#c10007", "#ff6467", "#460809"],
  rose: ["#ff2056", "#c70036", "#ff637e", "#4d0218"],
  sky: ["#00a6f4", "#0069a8", "#00bcff", "#052f4a"],
  teal: ["#00bba7", "#00786f", "#00d5be", "#022f2e"],
  violet: ["#8e51ff", "#7008e7", "#a684ff", "#2f0d68"],
  yellow: ["#f0b100", "#a65f00", "#fdc700", "#432004"],
} as const

export const THEME_COLORS: { key: string; label: string }[] = [
  { key: "default", label: "Padrão" },
  { key: "neutral", label: "Neutro" },
  { key: "amber", label: "Âmbar" },
  { key: "blue", label: "Azul" },
  { key: "cyan", label: "Ciano" },
  { key: "emerald", label: "Esmeralda" },
  { key: "fuchsia", label: "Fúcsia" },
  { key: "green", label: "Verde" },
  { key: "indigo", label: "Índigo" },
  { key: "lime", label: "Lima" },
  { key: "orange", label: "Laranja" },
  { key: "pink", label: "Rosa" },
  { key: "purple", label: "Roxo" },
  { key: "red", label: "Vermelho" },
  { key: "rose", label: "Rosé" },
  { key: "sky", label: "Céu" },
  { key: "teal", label: "Verde-azulado" },
  { key: "violet", label: "Violeta" },
  { key: "yellow", label: "Amarelo" },
]

/** `{ primary, onPrimary }` of a palette, or null for the default green. */
export function accentFor(key: string | null | undefined, dark: boolean): { primary: string; onPrimary: string } | null {
  if (key === "neutral") {
    return dark ? { primary: "#e5e5e5", onPrimary: "#171717" } : { primary: "#171717", onPrimary: "#ffffff" }
  }
  const shades = key && key in SHADES ? SHADES[key as keyof typeof SHADES] : null
  if (!shades) return null
  return dark ? { primary: shades[2], onPrimary: shades[3] } : { primary: shades[1], onPrimary: "#ffffff" }
}
