"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { BarChart } from "@mui/x-charts/BarChart";
import { ChartsTooltipContainer, useAxesTooltip, useItemTooltip } from "@mui/x-charts/ChartsTooltip";
import { LineChart } from "@mui/x-charts/LineChart";
import { PieChart } from "@mui/x-charts/PieChart";
import type { ChartKind, ChartSeries } from "./chart-types";
import { useMediaQuery } from "@/hooks/use-media-query";
import { categoryTicks, nameAxis, valueAxisWidth } from "@/lib/chart-axis";
import { formatNumber } from "@/utils/format";

/** Fixed categorical order (blue, orange, aqua, yellow, magenta, green, violet, red) — never reassigned by rank. */
const CATEGORY_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
  "var(--chart-7)",
  "var(--chart-8)",
];

const axisSx = {
  "& .MuiChartsAxis-tickLabel": { fill: "var(--muted-foreground)", fontSize: 12 },
  "& .MuiChartsAxis-line, & .MuiChartsAxis-tick": { display: "none" },
  "& .MuiChartsGrid-line": { stroke: "var(--border)", strokeDasharray: "3 3" },
} as const;

/** A `null` value is a day without measurements: lines break there, bars are left out. */
type DatumRecord = Record<string, string | number | null>;

export interface MultiTypeChartProps {
  /** Bar or slice clicked: its position in `data`. */
  onSelect?: (dataIndex: number) => void;
  data: DatumRecord[];
  nameKey: string;
  series: ChartSeries[];
  kind: ChartKind;
  colorByIndex?: boolean;
  statusColorMap?: Record<string, string>;
  /** Field in `data` holding a per-row hex color (e.g. the client's registered color).
   * Takes priority over `colorByIndex`/`series.color` on single-series charts only: with several
   * series each keeps its own color, so the bars match the legend. */
  colorKey?: string;
  /** Which series pie/donut encodes when there's more than one (ignored otherwise). */
  pieSeriesKey?: string;
  emptyMessage?: string;
  height?: number;
  valueFormatter?: (value: number) => string;
  /** Extra content under the hovered category's values. */
  tooltipDetails?: (dataIndex: number) => React.ReactNode;
  /** Bars: stack every series in one column (e.g. sucesso + falha). */
  stacked?: boolean;
  /** Lines: fill the area under each line. */
  area?: boolean;
  /** The values are fractions of a quantity (%, R$ cents…): keeps fractional ticks instead of whole numbers. */
  decimal?: boolean;
  /** Single-series bars that can be negative: the axis includes zero, negatives are red and every
   *  bar shows its value, so a -100% bar never reads as a positive one. */
  signed?: boolean;
}

const TooltipDetailsContext = createContext<MultiTypeChartProps["tooltipDetails"]>(undefined);

/** The axis tooltip (category and series values) followed by the chart's `tooltipDetails`. */
function DetailedAxisTooltip() {
  return (
    <ChartsTooltipContainer trigger="axis">
      <DetailedAxisTooltipContent />
    </ChartsTooltipContainer>
  );
}

function DetailedAxisTooltipContent() {
  const details = useContext(TooltipDetailsContext);
  const axis = useAxesTooltip()?.[0];
  if (!axis) return null;
  return (
    <div className="pointer-events-none w-max min-w-44 max-w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-lg border bg-popover text-sm text-popover-foreground shadow-lg">
      <p className="border-b px-3 py-1.5 font-medium">{axis.axisFormattedValue}</p>
      <div className="space-y-1 px-3 py-2">
        {axis.seriesItems.map((item) => (
          <p key={String(item.seriesId)} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: item.color }} />
            <span className="text-muted-foreground">{item.formattedLabel}</span>
            <span className="ml-auto pl-3 font-medium tabular-nums">{item.formattedValue}</span>
          </p>
        ))}
      </div>
      {details?.(axis.dataIndex)}
    </div>
  );
}

/** The item tooltip of pies and donuts (hovered slice) followed by the chart's `tooltipDetails`. */
function DetailedItemTooltip() {
  return (
    <ChartsTooltipContainer trigger="item">
      <DetailedItemTooltipContent />
    </ChartsTooltipContainer>
  );
}

function DetailedItemTooltipContent() {
  const details = useContext(TooltipDetailsContext);
  const item = useItemTooltip<"pie">();
  if (!item || item.identifier.dataIndex === undefined) return null;
  return (
    <div className="pointer-events-none w-max min-w-44 max-w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-lg border bg-popover text-sm text-popover-foreground shadow-lg">
      <p className="flex items-center gap-2 px-3 py-1.5">
        <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: item.color }} />
        <span className="font-medium">{item.label}</span>
        <span className="ml-auto pl-3 font-medium tabular-nums">{item.formattedValue}</span>
      </p>
      {details?.(item.identifier.dataIndex)}
    </div>
  );
}

function truncateLabel(value: string, max = 16) {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

function resolveColor(
  name: string,
  index: number,
  fallback: string | undefined,
  colorByIndex: boolean,
  statusColorMap?: Record<string, string>,
  rowColor?: string,
  fixedColor?: string
) {
  if (fixedColor) return fixedColor;
  if (rowColor) return rowColor;
  if (colorByIndex) return CATEGORY_COLORS[index % CATEGORY_COLORS.length];
  return statusColorMap?.[name] ?? fallback ?? CATEGORY_COLORS[0];
}

/** Pie/donut slices always need visually distinct colors — unlike bars, a flat single
 * fallback color would make every slice indistinguishable, so this ignores `colorByIndex`
 * and always cycles the categorical palette (statusColorMap and a per-row `colorKey` color
 * still take priority). A series marked `fixedColor` (e.g. "excedente") wins over all of that. */
function resolvePieColor(name: string, index: number, statusColorMap?: Record<string, string>, rowColor?: string, fixedColor?: string) {
  return fixedColor || rowColor || statusColorMap?.[name] || CATEGORY_COLORS[index % CATEGORY_COLORS.length];
}

export function MultiTypeChart({
  data,
  nameKey,
  series,
  kind,
  colorByIndex = false,
  statusColorMap,
  colorKey,
  pieSeriesKey,
  emptyMessage = "Nenhum dado disponível",
  height = 260,
  valueFormatter = formatNumber,
  tooltipDetails,
  stacked = false,
  area = false,
  decimal = false,
  signed = false,
  onSelect,
}: MultiTypeChartProps) {
  // Phones (< md, same cutoff as the rest of the app): compact axes, legend under the chart, taller pies.
  const narrow = useMediaQuery("(max-width: 767px)");
  // Labels are laid out from the chart's real width, not the screen's: two charts side by side are
  // narrow on a wide screen too.
  const [width, setWidth] = useState(0);
  const measure = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  if (data.length === 0 || series.length === 0) {
    return (
      <div className="flex items-center justify-center text-sm text-muted-foreground" style={{ height }}>
        {emptyMessage}
      </div>
    );
  }

  const categories = data.map((entry) => String(entry[nameKey]));
  const formatValue = (value: number | null) => (value == null ? "" : valueFormatter(Number(value)));
  const hideLegend = series.length <= 1;
  const longest = Math.max(0, ...categories.map((c) => c.length));
  // Value axis: as wide as its largest formatted label, so numbers are never cut ("10,0…").
  const totals = data.map((entry) => series.reduce((sum, s) => (stacked ? sum + (Number(entry[s.key]) || 0) : Math.max(sum, Math.abs(Number(entry[s.key]) || 0))), 0));
  const largest = Math.max(0, ...totals);
  const yWidth = valueAxisWidth([largest, -largest, Math.round(largest)].map((v) => valueFormatter(v)));
  const labelChars = narrow ? 7 : 10;
  const ticks = categoryTicks(categories.length, Math.min(longest, labelChars + 1), (width || 360) - yWidth - 24);
  const categoryAxisProps = {
    ...(ticks.slanted ? { height: 56, tickLabelStyle: { angle: -35, textAnchor: "end" as const, fontSize: 11 } } : {}),
    tickLabelInterval: (_v: unknown, i: number) => i % ticks.every === 0,
  };
  // Only the axis is truncated: the tooltip always shows the full name.
  const truncated = (max: number) => (v: string, ctx: { location: string }) => (ctx.location === "tick" ? truncateLabel(String(v), max) : String(v));
  const valueAxisBase = {
    ...(decimal ? {} : { tickMinStep: 1 }),
    valueFormatter: (v: number) => valueFormatter(v),
  };
  const legendProps = narrow
    ? { direction: "horizontal" as const, position: { vertical: "bottom" as const, horizontal: "center" as const }, sx: { fontSize: 11, color: "var(--muted-foreground)" } }
    : { sx: { fontSize: 12, color: "var(--muted-foreground)" } };
  const margin = { left: 8, right: narrow ? 8 : 16 };

  const tooltipSlots = tooltipDetails ? { tooltip: DetailedAxisTooltip } : undefined;
  const withDetails = (chart: React.ReactElement) => (
    <div ref={measure} className="min-w-0">
      <TooltipDetailsContext.Provider value={tooltipDetails}>{chart}</TooltipDetailsContext.Provider>
    </div>
  );

  if (kind === "line") {
    return withDetails(
      <LineChart
        slots={tooltipSlots}
        height={height}
        grid={{ horizontal: true }}
        sx={axisSx}
        hideLegend={hideLegend}
        margin={margin}
        slotProps={{ legend: legendProps }}
        xAxis={[{ scaleType: "point", data: categories, valueFormatter: truncated(labelChars), ...categoryAxisProps }]}
        yAxis={[{ ...valueAxisBase, width: yWidth }]}
        series={series.map((s, i) => ({
          id: s.key,
          label: s.name,
          data: data.map((entry) => (entry[s.key] === null ? null : Number(entry[s.key]) || 0)),
          color: s.color ?? CATEGORY_COLORS[i % CATEGORY_COLORS.length],
          // Straight segments: a smoothed curve draws values that never existed between two days.
          curve: "linear",
          // Marks keep a day between two gaps visible (it has no segment to show it).
          showMark: data.some((entry) => entry[s.key] === null),
          ...(area ? { area: true, ...(stacked ? { stack: "total" } : {}) } : {}),
          valueFormatter: formatValue,
        }))}
      />
    );
  }

  if (kind === "bar-v" || kind === "bar-h") {
    const isHorizontal = kind === "bar-h";
    const names = nameAxis(longest, width);
    const bandAxis = {
      scaleType: "band" as const,
      data: categories,
      valueFormatter: truncated(isHorizontal ? names.maxChars : labelChars),
      categoryGapRatio: 0.35,
    };
    const values = signed ? data.map((entry) => Number(entry[series[0].key]) || 0) : [];
    const valueAxis = {
      ...valueAxisBase,
      ...(signed ? { min: Math.min(0, ...values), max: Math.max(0, ...values) } : {}),
    };
    // Horizontal bars: the values run along the bottom, so give each tick room for its label.
    const valueX = { ...valueAxis, tickNumber: Math.max(2, Math.min(8, Math.floor((width || 360) / (yWidth + 24)))) };
    return withDetails(
      <BarChart
        slots={tooltipSlots}
        height={height}
        layout={isHorizontal ? "horizontal" : "vertical"}
        grid={isHorizontal ? { vertical: true } : { horizontal: true }}
        borderRadius={4}
        {...(onSelect ? { onAxisClick: (_event: unknown, axis: { dataIndex: number } | null) => axis && onSelect(axis.dataIndex), style: { cursor: "pointer" } } : {})}
        sx={axisSx}
        hideLegend={hideLegend}
        xAxis={isHorizontal ? [valueX] : [{ ...bandAxis, ...categoryAxisProps }]}
        yAxis={isHorizontal ? [{ ...bandAxis, width: names.width }] : [{ ...valueAxis, width: yWidth }]}
        margin={margin}
        slotProps={{ legend: legendProps }}
        series={series.map((s, si) => ({
          id: s.key,
          label: s.name,
          data: data.map((entry) => (entry[s.key] === null ? null : Number(entry[s.key]) || 0)),
          color: s.color ?? CATEGORY_COLORS[si % CATEGORY_COLORS.length],
          valueFormatter: formatValue,
          ...(stacked ? { stack: "total" } : {}),
          ...(signed ? { barLabel: (item: { value: number | null }) => formatValue(item.value) } : {}),
          // Per-bar colors (a row's own color, the category palette or a status map) only with a single
          // series: with several, each series keeps the color shown in the legend.
          ...(series.length === 1
            ? {
                colorGetter: ({ dataIndex }: { dataIndex: number }) => {
                  if (signed) return (values[dataIndex] ?? 0) < 0 ? "var(--chart-critical)" : "var(--chart-good)";
                  const entry = data[dataIndex];
                  const rowColor = colorKey && entry?.[colorKey] ? String(entry[colorKey]) : undefined;
                  return resolveColor(categories[dataIndex] ?? "", dataIndex, s.color, colorByIndex, statusColorMap, rowColor, s.fixedColor ? s.color : undefined);
                },
              }
            : {}),
        }))}
      />
    );
  }

  // pie / donut
  const measureKey = series.length > 1 ? (pieSeriesKey ?? series[0].key) : series[0].key;
  const measureSeries = series.find((s) => s.key === measureKey);
  const fixedColor = measureSeries?.fixedColor ? measureSeries.color : undefined;
  const pieData = data.map((entry, i) => {
    const name = String(entry[nameKey]);
    const rowColor = colorKey && entry[colorKey] ? String(entry[colorKey]) : undefined;
    return { id: `${name}-${i}`, label: name, value: Number(entry[measureKey]) || 0, color: resolvePieColor(name, i, statusColorMap, rowColor, fixedColor) };
  });

  return withDetails(
    <PieChart
      {...(onSelect ? { onItemClick: (_event: unknown, item: { dataIndex: number }) => onSelect(item.dataIndex), style: { cursor: "pointer" } } : {})}
      slots={tooltipDetails ? { tooltip: DetailedItemTooltip } : undefined}
      height={narrow ? height + 60 : height}
      series={[
        {
          data: pieData,
          innerRadius: kind === "donut" ? "55%" : 0,
          outerRadius: "80%",
          paddingAngle: 2,
          cornerRadius: 3,
          valueFormatter: (item) => valueFormatter(Number(item.value)),
        },
      ]}
      slotProps={{ legend: legendProps }}
    />
  );
}
