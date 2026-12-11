/** The colors Google Calendar paints on screen. Pure and client-safe. */

/** `event.colorId`, which overrides the calendar's color. */
export const EVENT_COLORS: Record<string, string> = {
  "1": "#7986cb",
  "2": "#33b679",
  "3": "#8e24aa",
  "4": "#e67c73",
  "5": "#f6bf26",
  "6": "#f4511e",
  "7": "#039be5",
  "8": "#616161",
  "9": "#3f51b5",
  "10": "#0b8043",
  "11": "#d50000",
}

/**
 * The API still answers `calendarList` with the classic palette, while Google's own screens paint the
 * modern one. A color the person typed in is not in the table and passes through.
 */
export const CALENDAR_COLORS: Record<string, string> = {
  "#ac725e": "#795548",
  "#d06b64": "#e67c73",
  "#f83a22": "#d50000",
  "#fa573c": "#f4511e",
  "#ff7537": "#ef6c00",
  "#ffad46": "#f09300",
  "#42d692": "#009688",
  "#16a765": "#0b8043",
  "#7bd148": "#7cb342",
  "#b3dc6c": "#c0ca33",
  "#fbe983": "#e4c441",
  "#fad165": "#f6bf26",
  "#92e1c0": "#33b679",
  "#9fe1e7": "#039be5",
  "#9fc6e7": "#4285f4",
  "#4986e7": "#3f51b5",
  "#9a9cff": "#7986cb",
  "#b99aff": "#b39ddb",
  "#c2c2c2": "#616161",
  "#cabdbf": "#a79b8e",
  "#cca6ac": "#ad1457",
  "#f691b2": "#d81b60",
  "#cd74e6": "#8e24aa",
  "#a47ae2": "#9e69af",
}

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

const DARK_TEXT = "#1f1f1f"

/** White or near-black, whichever reads better on `#rrggbb`. */
export function textOn(color: string): string {
  const background = luminance(color)
  const onWhite = 1.05 / (background + 0.05)
  const onDark = (background + 0.05) / (luminance(DARK_TEXT) + 0.05)
  return onWhite >= onDark ? "#ffffff" : DARK_TEXT
}
