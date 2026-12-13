/**
 * The web's insight kit (components/dashboard/insights/insight-parts.tsx + shared/charts) on the
 * phone: KPI cards, one chart card with the same kinds (vertical / horizontal bars, stacked bars,
 * line, donut) and the weekday × hour heatmap. Drawn with react-native-svg; tapping a bar or point
 * shows its values under the chart (the web's tooltip).
 */
import { useState, type ReactNode } from "react"
import { Pressable, ScrollView, Text, View } from "react-native"
import Svg, { Circle, G, Line, Path, Polyline, Rect } from "react-native-svg"

import { formatNumber } from "@/lib/format"
import { font, radius, spacing, useTheme } from "@/theme/theme"

import { Card, Chip, Muted, Row, Skeleton } from "./ui"

// ── Palette (app/globals.css --cat-1…8, --chart-good/warning/critical) ─────────────────────────

const CAT_LIGHT = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"]
const CAT_DARK = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"]
export const OK_COLOR = "#0ca30c"
export const WARN_COLOR = "#fab219"
export const FAIL_COLOR = "#d03b3b"

/** "var(--cat-3)" / "cat-3" / "#hex" → a color for the current theme. */
export function useChartColor() {
  const { dark } = useTheme()
  const cats = dark ? CAT_DARK : CAT_LIGHT
  return (color: string | undefined, index = 0): string => {
    const match = color?.match(/cat-(\d)/)
    if (match) return cats[(Number(match[1]) - 1) % 8]
    if (color?.includes("chart-good")) return OK_COLOR
    if (color?.includes("chart-warning")) return WARN_COLOR
    if (color?.includes("chart-critical")) return FAIL_COLOR
    if (color && !color.startsWith("var(")) return color
    return cats[index % 8]
  }
}

/** The web's colored(): one palette color per category unless the row carries one. */
export function colored(rows: { name: string; value: number; color?: string | null }[]): ChartRow[] {
  return rows.map((row, i) => ({ name: row.name, value: row.value, color: row.color ?? `cat-${(i % 8) + 1}` }))
}

// ── Formatters (components/dashboard/insights/format.ts) ─────────────────────────────────────

export const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
export const percent = (value: number | null | undefined) =>
  value == null ? "—" : `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`
export const hoursLabel = (value: number) => `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}h`
export function ms(value: number): string {
  if (value < 1000) return `${Math.round(value)}ms`
  if (value < 60000) return `${(value / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}s`
  const total = Math.round(value / 1000)
  return `${Math.floor(total / 60)}m ${total % 60}s`
}

// ── KPIs ───────────────────────────────────────────────────────────────────────────────────────

export type Tone = "good" | "warn" | "bad" | "neutral"

export function KpiGrid({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>{children}</View>
}

export function KpiCard({
  title,
  value,
  hint,
  tone = "neutral",
  pending,
}: {
  title: string
  value: string | number
  hint?: string
  tone?: Tone
  pending?: boolean
}) {
  const { colors } = useTheme()
  const toneColor = { good: OK_COLOR, warn: "#d97706", bad: FAIL_COLOR, neutral: colors.text }[tone]
  return (
    <Card style={{ flexBasis: "47%", flexGrow: 1, gap: 4, paddingVertical: spacing.md }}>
      <Muted numberOfLines={2}>{title}</Muted>
      {pending ? (
        <Skeleton height={24} width="60%" />
      ) : (
        <Text style={[font.title, { color: toneColor, fontSize: 20 }]} numberOfLines={1} adjustsFontSizeToFit>
          {typeof value === "number" ? value.toLocaleString("pt-BR") : value}
        </Text>
      )}
      {hint ? <Muted numberOfLines={2}>{hint}</Muted> : null}
    </Card>
  )
}

export function ChartSection({ title, children }: { title: string; children: ReactNode }) {
  const { colors } = useTheme()
  return (
    <View style={{ gap: spacing.md }}>
      <Text style={[font.heading, { color: colors.text }]}>{title}</Text>
      {children}
    </View>
  )
}

// ── Chart card ─────────────────────────────────────────────────────────────────────────────────

export type ChartRow = Record<string, string | number | null | undefined>
export type Series = { key: string; name: string; color?: string }
export type ChartKind = "bar-v" | "bar-h" | "line" | "donut"

const KIND_LABEL: Record<ChartKind, string> = { "bar-v": "Colunas", "bar-h": "Barras", line: "Linha", donut: "Rosca" }

export function InsightChart({
  title,
  data,
  nameKey = "name",
  series,
  colorKey,
  kind: defaultKind = "bar-v",
  allowedKinds,
  stacked,
  valueFormatter = (v) => formatNumber(v, 1),
  emptyMessage = "Nenhum dado no período",
  pending,
}: {
  title: string
  data: ChartRow[] | null | undefined
  nameKey?: string
  series: Series[]
  colorKey?: string
  kind?: ChartKind
  allowedKinds?: ChartKind[]
  stacked?: boolean
  valueFormatter?: (value: number) => string
  emptyMessage?: string
  pending?: boolean
}) {
  const { colors } = useTheme()
  const colorOf = useChartColor()
  const [kind, setKind] = useState<ChartKind>(defaultKind)
  const [selected, setSelected] = useState<number | null>(null)
  const rows = data ?? []
  const value = (row: ChartRow, key: string) => Number(row[key] ?? 0) || 0
  const empty = !rows.length || rows.every((row) => series.every((s) => !value(row, s.key)))
  const kinds =
    allowedKinds ?? (series.length === 1 ? (["bar-v", "bar-h", "line", "donut"] as ChartKind[]) : [defaultKind])
  const seriesColor = (s: Series, i: number) => colorOf(s.color, i)
  const rowColor = (row: ChartRow, i: number) =>
    colorKey && typeof row[colorKey] === "string" ? colorOf(String(row[colorKey]), i) : seriesColor(series[0], i)

  return (
    <Card style={{ gap: spacing.md }}>
      <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }} gap={spacing.sm}>
        <Text style={[font.body, { color: colors.text, fontWeight: "600", flex: 1 }]}>{title}</Text>
        {kinds.length > 1 && !empty ? (
          <Pressable
            hitSlop={8}
            onPress={() => setKind(kinds[(kinds.indexOf(kind) + 1) % kinds.length])}
            accessibilityRole="button"
            accessibilityLabel="Trocar tipo de gráfico"
          >
            <Text style={[font.small, { color: colors.primary }]}>{KIND_LABEL[kind]}</Text>
          </Pressable>
        ) : null}
      </Row>
      {pending && !rows.length ? (
        <Skeleton height={160} />
      ) : empty ? (
        <Muted style={{ paddingVertical: spacing.lg, textAlign: "center" }}>{emptyMessage}</Muted>
      ) : kind === "donut" ? (
        <Donut rows={rows} nameKey={nameKey} valueKey={series[0].key} color={rowColor} format={valueFormatter} />
      ) : kind === "bar-h" ? (
        <HorizontalBars
          rows={rows}
          nameKey={nameKey}
          series={series}
          color={(s, i, row, r) => (series.length === 1 && colorKey ? rowColor(row, r) : seriesColor(s, i))}
          format={valueFormatter}
        />
      ) : (
        <VerticalChart
          rows={rows}
          nameKey={nameKey}
          series={series}
          line={kind === "line"}
          stacked={!!stacked}
          color={(s, i, row, r) => (series.length === 1 && colorKey ? rowColor(row, r) : seriesColor(s, i))}
          selected={selected}
          onSelect={setSelected}
        />
      )}
      {!empty && kind !== "donut" && kind !== "bar-h" ? (
        <>
          {series.length > 1 ? (
            <Row wrap gap={spacing.md}>
              {series.map((s, i) => (
                <Legend key={s.key} color={seriesColor(s, i)} label={s.name} />
              ))}
            </Row>
          ) : null}
          {selected !== null && rows[selected] ? (
            <View style={{ backgroundColor: colors.input, borderRadius: radius.sm, padding: spacing.sm, gap: 2 }}>
              <Text style={[font.small, { color: colors.text, fontWeight: "600" }]}>
                {String(rows[selected][nameKey] ?? "")}
              </Text>
              {series.map((s, i) => (
                <Legend
                  key={s.key}
                  color={seriesColor(s, i)}
                  label={`${s.name}: ${valueFormatter(value(rows[selected], s.key))}`}
                />
              ))}
            </View>
          ) : (
            <Muted>Toque numa coluna para ver os valores.</Muted>
          )}
        </>
      ) : null}
    </Card>
  )
}

function Legend({ color, label }: { color: string; label: string }) {
  const { colors } = useTheme()
  return (
    <Row gap={6}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
      <Text style={[font.small, { color: colors.text }]}>{label}</Text>
    </Row>
  )
}

const CHART_HEIGHT = 160

function VerticalChart({
  rows,
  nameKey,
  series,
  line,
  stacked,
  color,
  selected,
  onSelect,
}: {
  rows: ChartRow[]
  nameKey: string
  series: Series[]
  line: boolean
  stacked: boolean
  color: (s: Series, i: number, row: ChartRow, r: number) => string
  selected: number | null
  onSelect: (index: number | null) => void
}) {
  const { colors } = useTheme()
  const v = (row: ChartRow, key: string) => Number(row[key] ?? 0) || 0
  const totals = rows.map((row) => (stacked ? series.reduce((sum, s) => sum + Math.max(0, v(row, s.key)), 0) : 0))
  const all = rows.flatMap((row) => series.map((s) => v(row, s.key)))
  const max = Math.max(1, ...(stacked ? totals : all))
  const min = Math.min(0, ...all)
  const span = max - min || 1
  const slot = Math.max(28, Math.min(56, 320 / Math.max(rows.length, 1)))
  const width = slot * rows.length
  const y = (value: number) => CHART_HEIGHT - ((value - min) / span) * CHART_HEIGHT
  const zeroY = y(0)
  const groups = stacked || line ? 1 : series.length
  const barWidth = Math.max(4, (slot * 0.7) / groups)

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View>
        <Svg width={width} height={CHART_HEIGHT + 2}>
          <Line x1={0} x2={width} y1={zeroY} y2={zeroY} stroke={colors.border} strokeWidth={1} />
          {selected !== null ? (
            <Rect x={selected * slot} y={0} width={slot} height={CHART_HEIGHT} fill={colors.input} />
          ) : null}
          {line
            ? series.map((s, si) => {
                // A null value (a date still in the future) ends the line instead of dropping to zero.
                const points = rows.map((row, r) => ({ row, r })).filter(({ row }) => row[s.key] !== null)
                return (
                  <G key={s.key}>
                    <Polyline
                      points={points.map(({ row, r }) => `${r * slot + slot / 2},${y(v(row, s.key))}`).join(" ")}
                      fill="none"
                      stroke={color(s, si, rows[0], 0)}
                      strokeWidth={2}
                    />
                    {points.map(({ row, r }) => (
                      <Circle key={r} cx={r * slot + slot / 2} cy={y(v(row, s.key))} r={3} fill={color(s, si, row, r)} />
                    ))}
                  </G>
                )
              })
            : rows.map((row, r) => {
                let base = 0
                return (
                  <G key={r}>
                    {series.map((s, si) => {
                      const value = v(row, s.key)
                      if (stacked) {
                        const top = y(base + Math.max(0, value))
                        const bottom = y(base)
                        base += Math.max(0, value)
                        return (
                          <Rect
                            key={s.key}
                            x={r * slot + (slot - barWidth) / 2}
                            y={top}
                            width={barWidth}
                            height={Math.max(0, bottom - top)}
                            fill={color(s, si, row, r)}
                          />
                        )
                      }
                      const top = Math.min(y(value), zeroY)
                      return (
                        <Rect
                          key={s.key}
                          x={r * slot + (slot - barWidth * groups) / 2 + si * barWidth}
                          y={top}
                          width={barWidth - 1}
                          height={Math.max(1, Math.abs(y(value) - zeroY))}
                          rx={2}
                          fill={value < 0 ? FAIL_COLOR : color(s, si, row, r)}
                        />
                      )
                    })}
                  </G>
                )
              })}
        </Svg>
        <View style={{ flexDirection: "row", position: "absolute", top: 0, left: 0 }}>
          {rows.map((_, r) => (
            <Pressable
              key={r}
              style={{ width: slot, height: CHART_HEIGHT }}
              onPress={() => onSelect(selected === r ? null : r)}
              accessibilityRole="button"
            />
          ))}
        </View>
        <View style={{ flexDirection: "row" }}>
          {rows.map((row, r) => (
            <Text
              key={r}
              style={[font.small, { width: slot, textAlign: "center", color: colors.muted, fontSize: 10 }]}
              numberOfLines={1}
            >
              {String(row[nameKey] ?? "")}
            </Text>
          ))}
        </View>
      </View>
    </ScrollView>
  )
}

function HorizontalBars({
  rows,
  nameKey,
  series,
  color,
  format,
}: {
  rows: ChartRow[]
  nameKey: string
  series: Series[]
  color: (s: Series, i: number, row: ChartRow, r: number) => string
  format: (value: number) => string
}) {
  const { colors } = useTheme()
  const v = (row: ChartRow, key: string) => Number(row[key] ?? 0) || 0
  const max = Math.max(1, ...rows.flatMap((row) => series.map((s) => v(row, s.key))))
  return (
    <View style={{ gap: spacing.sm }}>
      {rows.map((row, r) => (
        <View key={r} style={{ gap: 3 }}>
          <Row style={{ justifyContent: "space-between" }} gap={spacing.sm}>
            <Text style={[font.small, { color: colors.text, flex: 1 }]} numberOfLines={1}>
              {String(row[nameKey] ?? "")}
            </Text>
            <Text style={[font.small, { color: colors.muted }]}>
              {series.map((s) => format(v(row, s.key))).join(" · ")}
            </Text>
          </Row>
          {series.map((s, si) => (
            <View key={s.key} style={{ height: 8, borderRadius: 4, backgroundColor: colors.input, overflow: "hidden" }}>
              <View
                style={{
                  width: `${Math.max(0, (v(row, s.key) / max) * 100)}%`,
                  height: "100%",
                  borderRadius: 4,
                  backgroundColor: color(s, si, row, r),
                }}
              />
            </View>
          ))}
        </View>
      ))}
    </View>
  )
}

function Donut({
  rows,
  nameKey,
  valueKey,
  color,
  format,
}: {
  rows: ChartRow[]
  nameKey: string
  valueKey: string
  color: (row: ChartRow, i: number) => string
  format: (value: number) => string
}) {
  const { colors } = useTheme()
  const values = rows.map((row) => Math.max(0, Number(row[valueKey] ?? 0) || 0))
  const total = values.reduce((a, b) => a + b, 0) || 1
  const size = 140
  const r = 56
  const stroke = 22
  const c = size / 2
  let angle = -Math.PI / 2
  const arc = (from: number, to: number) => {
    const large = to - from > Math.PI ? 1 : 0
    const p = (a: number) => `${c + r * Math.cos(a)} ${c + r * Math.sin(a)}`
    return `M ${p(from)} A ${r} ${r} 0 ${large} 1 ${p(to)}`
  }
  return (
    <Row gap={spacing.lg} style={{ alignItems: "center" }}>
      <Svg width={size} height={size}>
        {values.length === 1 || values.filter(Boolean).length === 1 ? (
          <Circle
            cx={c}
            cy={c}
            r={r}
            stroke={color(rows[values.findIndex(Boolean)], values.findIndex(Boolean))}
            strokeWidth={stroke}
            fill="none"
          />
        ) : (
          values.map((value, i) => {
            if (!value) return null
            const from = angle
            const to = angle + (value / total) * Math.PI * 2
            angle = to
            return <Path key={i} d={arc(from, to - 0.01)} stroke={color(rows[i], i)} strokeWidth={stroke} fill="none" />
          })
        )}
      </Svg>
      <View style={{ flex: 1, gap: 4 }}>
        {rows.map((row, i) => (
          <Row key={i} gap={6}>
            <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color(row, i) }} />
            <Text style={[font.small, { color: colors.text, flex: 1 }]} numberOfLines={1}>
              {String(row[nameKey] ?? "")}
            </Text>
            <Text style={[font.small, { color: colors.muted }]}>
              {format(values[i])} · {percent((values[i] / total) * 100)}
            </Text>
          </Row>
        ))}
      </View>
    </Row>
  )
}

// ── Heatmap (components/shared/charts/heatmap-card.tsx) ────────────────────────────────────────

export function Heatmap({
  title,
  values,
  rowLabels,
  colLabels,
  unit = "",
  color = "#257de0",
  emptyMessage = "Nenhum dado disponível",
}: {
  title: string
  values: number[][]
  rowLabels: string[]
  colLabels: string[]
  unit?: string
  color?: string
  emptyMessage?: string
}) {
  const { colors } = useTheme()
  const [selected, setSelected] = useState<[number, number] | null>(null)
  const max = Math.max(0, ...values.flat())
  const cell = 18
  return (
    <Card style={{ gap: spacing.md }}>
      <Text style={[font.body, { color: colors.text, fontWeight: "600" }]}>{title}</Text>
      {!max ? (
        <Muted style={{ paddingVertical: spacing.lg, textAlign: "center" }}>{emptyMessage}</Muted>
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ gap: 2 }}>
              {values.map((row, r) => (
                <Row key={r} gap={2}>
                  <Text style={[font.small, { width: 30, color: colors.muted, fontSize: 10 }]}>{rowLabels[r]}</Text>
                  {row.map((value, col) => (
                    <Pressable
                      key={col}
                      onPress={() => setSelected([r, col])}
                      style={{
                        width: cell,
                        height: cell,
                        borderRadius: 3,
                        backgroundColor: value ? color : colors.input,
                        opacity: value ? 0.2 + 0.8 * (value / max) : 1,
                      }}
                    />
                  ))}
                </Row>
              ))}
              <Row gap={2}>
                <View style={{ width: 30 }} />
                {colLabels.map((label, col) => (
                  <Text key={col} style={{ width: cell, fontSize: 8, color: colors.muted, textAlign: "center" }}>
                    {col % 3 === 0 ? label : ""}
                  </Text>
                ))}
              </Row>
            </View>
          </ScrollView>
          <Muted>
            {selected
              ? `${rowLabels[selected[0]]} ${colLabels[selected[1]]}: ${(values[selected[0]]?.[selected[1]] ?? 0).toLocaleString("pt-BR")} ${unit}`
              : "Toque num quadro para ver o total."}
          </Muted>
        </>
      )}
    </Card>
  )
}

// ── Table (components/dashboard/insights/insight-table.tsx) ────────────────────────────────────

export type TableColumn<T> = {
  key: keyof T & string
  label: string
  /** Text shown; defaults to the raw value. */
  format?: (row: T) => string
  /** Value used for sorting; defaults to the raw value. */
  sortValue?: (row: T) => number | string
}

/** The web table as on a phone: one block per row, sorted by the chosen column (tap again to invert). */
export function InsightTable<T extends object>({
  title,
  rows,
  columns,
  initialSort,
  emptyMessage = "Nenhum dado disponível",
  maxRows = 20,
  pending,
}: {
  title: string
  rows: T[]
  columns: TableColumn<T>[]
  initialSort?: { key: keyof T & string; direction: "asc" | "desc" }
  emptyMessage?: string
  maxRows?: number
  pending?: boolean
}) {
  const { colors } = useTheme()
  const [sort, setSort] = useState(initialSort ?? { key: columns[0].key, direction: "asc" as const })
  const [all, setAll] = useState(false)
  const column = columns.find((c) => c.key === sort.key) ?? columns[0]
  const value = (row: T) => (column.sortValue ? column.sortValue(row) : (row[column.key] as number | string))
  const sorted = [...rows].sort((a, b) => {
    const va = value(a)
    const vb = value(b)
    const order =
      typeof va === "number" && typeof vb === "number" ? va - vb : String(va ?? "").localeCompare(String(vb ?? ""), "pt-BR")
    return sort.direction === "asc" ? order : -order
  })
  const text = (c: TableColumn<T>, row: T) => (c.format ? c.format(row) : String(row[c.key] ?? ""))

  return (
    <Card style={{ gap: spacing.md }}>
      <Text style={[font.body, { color: colors.text, fontWeight: "600" }]}>{title}</Text>
      {pending && !rows.length ? (
        <Skeleton height={120} />
      ) : !rows.length ? (
        <Muted style={{ paddingVertical: spacing.lg, textAlign: "center" }}>{emptyMessage}</Muted>
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
            {columns.map((c) => (
              <Chip
                key={c.key}
                label={c.key === sort.key ? `${c.label} ${sort.direction === "asc" ? "↑" : "↓"}` : c.label}
                selected={c.key === sort.key}
                onPress={() =>
                  setSort({ key: c.key, direction: c.key === sort.key && sort.direction === "desc" ? "asc" : "desc" })
                }
              />
            ))}
          </ScrollView>
          {(all ? sorted : sorted.slice(0, maxRows)).map((row, r) => (
            <View
              key={r}
              style={{ gap: 2, paddingTop: r ? spacing.sm : 0, borderTopWidth: r ? 0.5 : 0, borderTopColor: colors.border }}
            >
              <Text style={[font.body, { color: colors.text, fontWeight: "500" }]} numberOfLines={2}>
                {text(columns[0], row)}
              </Text>
              {columns.slice(1).map((c) => (
                <Row key={c.key} style={{ justifyContent: "space-between" }} gap={spacing.md}>
                  <Muted>{c.label}</Muted>
                  <Text style={[font.small, { color: colors.text, flexShrink: 1 }]} numberOfLines={1}>
                    {text(c, row)}
                  </Text>
                </Row>
              ))}
            </View>
          ))}
          {sorted.length > maxRows ? (
            <Pressable onPress={() => setAll((v) => !v)} accessibilityRole="button" hitSlop={8}>
              <Text style={[font.small, { color: colors.primary, textAlign: "center" }]}>
                {all ? "Mostrar menos" : `Mostrar os ${sorted.length}`}
              </Text>
            </Pressable>
          ) : null}
        </>
      )}
    </Card>
  )
}
