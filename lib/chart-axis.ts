/** Sizing of chart axes from the space they actually have (pure, so it is unit tested). */

const CHAR_PX = 7
/** Room a slanted label takes along the axis. */
const SLANTED_PX = 18

export type CategoryTicks = {
  /** Slanted labels, when they would not fit side by side. */
  slanted: boolean
  /** Show one label every `every` categories. */
  every: number
}

/** How to label `count` categories across `plotWidth` px without overlapping. */
export function categoryTicks(count: number, longestLabel: number, plotWidth: number): CategoryTicks {
  if (count === 0 || plotWidth <= 0) return { slanted: false, every: 1 }
  const slot = plotWidth / count
  const labelPx = longestLabel * CHAR_PX + 6
  if (slot >= labelPx) return { slanted: false, every: 1 }
  return { slanted: true, every: Math.max(1, Math.ceil(SLANTED_PX / slot)) }
}

/** Width of a value axis wide enough for its largest formatted label ("R$ 10.153", "100,5%"). */
export function valueAxisWidth(labels: string[]): number {
  const longest = Math.max(0, ...labels.map((label) => label.length))
  return Math.min(120, Math.max(36, longest * CHAR_PX + 12))
}

/** Width and truncation of the category axis of horizontal bars: names get up to a third of the chart. */
export function nameAxis(longestLabel: number, chartWidth: number): { width: number; maxChars: number } {
  const limit = chartWidth > 0 ? Math.max(90, Math.min(240, Math.round(chartWidth * 0.34))) : 110
  const width = Math.min(limit, Math.max(60, longestLabel * CHAR_PX + 12))
  return { width, maxChars: Math.max(6, Math.floor((width - 12) / CHAR_PX)) }
}
