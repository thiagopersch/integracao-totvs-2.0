/** Color helpers shared with the web (lib/colors.ts): same random color and badge contrast rules. */

export function randomColor(): string {
  return `#${Math.floor(Math.random() * 0xffffff)
    .toString(16)
    .padStart(6, "0")}`
}

export const isHexColor = (value: string) => /^#[0-9a-fA-F]{6}$/.test(value)

function luminance(hex: string): number {
  const h = hex.replace("#", "")
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.substring(i, i + 2), 16) / 255)
  return 0.299 * r + 0.587 * g + 0.114 * b
}

export function shadeColor(hex: string, percent: number): string {
  const h = hex.replace("#", "")
  const adjust = (i: number) => {
    const c = parseInt(h.substring(i, i + 2), 16)
    const next = Math.round(Math.min(255, Math.max(0, c + (c * percent) / 100)))
    return next.toString(16).padStart(2, "0")
  }
  return `#${adjust(0)}${adjust(2)}${adjust(4)}`
}

/** Text over a `color`-tinted badge, readable in either theme (web getBadgeTextColor). */
export function badgeTextColor(hex: string, dark: boolean): string {
  if (!isHexColor(hex)) return hex
  const light = luminance(hex) > 0.6
  if (!dark && light) return shadeColor(hex, -40)
  if (dark && !light) return shadeColor(hex, 40)
  return hex
}

/** Preset swatches of the color picker (any hex can still be typed). */
export const SWATCHES = [
  "#ef4444",
  "#f97316",
  "#f59e0b",
  "#eab308",
  "#84cc16",
  "#22c55e",
  "#10b981",
  "#14b8a6",
  "#06b6d4",
  "#0ea5e9",
  "#3b82f6",
  "#6366f1",
  "#8b5cf6",
  "#a855f7",
  "#d946ef",
  "#ec4899",
  "#f43f5e",
  "#64748b",
]
