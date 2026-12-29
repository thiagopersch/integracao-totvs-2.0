import jsPDF from "jspdf"
import autoTable from "jspdf-autotable"
import type { getDemandExportData } from "@/actions/export"
import { displayValue } from "@/lib/export-mappers"
import { APP_TIME_ZONE } from "@/utils/format"

type ExportData = Extract<Awaited<ReturnType<typeof getDemandExportData>>, { success: true }>
type Bar = { name: string; values: number[] }

const MARGIN = 32
const CHART_HEIGHT = 230
const PALETTE: [number, number, number][] = [
  [37, 99, 235],
  [22, 163, 74],
  [234, 88, 12],
  [147, 51, 234],
  [220, 38, 38],
  [8, 145, 178],
  [202, 138, 4],
  [219, 39, 119],
]

/**
 * "Relatório de Demandas" in PDF, built on the server for the mobile app — same document as the web's
 * demand-export-pdf-builder.tsx (title, client, generation time, the four charts, then the table),
 * with the charts drawn as vector bars instead of screenshots of the web charts.
 */
export function demandsPdfBase64(data: ExportData, clientLabel: string, generatedAt?: string): string {
  const doc = new jsPDF({ orientation: "landscape", unit: "pt" })
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()

  doc.setFontSize(16)
  doc.text("Relatório de Demandas", MARGIN, 40)
  doc.setFontSize(10)
  doc.text(`Cliente: ${clientLabel}`, MARGIN, 58)
  // The app sends its own clock (the web prints the browser's local time).
  doc.text(`Gerado em: ${generatedAt || new Date().toLocaleString("pt-BR", { timeZone: APP_TIME_ZONE })}`, MARGIN, 72)

  const charts: { title: string; series: string[]; bars: Bar[]; colorByIndex?: boolean }[] = [
    {
      title: "Demandas por status",
      series: ["Quantidade"],
      bars: data.demandsByStatus.map((d) => ({ name: d.name, values: [d.value] })),
      colorByIndex: true,
    },
    {
      title: "Demandas por analista",
      series: ["Quantidade"],
      bars: data.demandsByAnalyst.map((d) => ({ name: d.name, values: [d.value] })),
    },
    ...(data.demandsByClient.length > 0
      ? [
          {
            title: "Demandas por cliente",
            series: ["Quantidade"],
            bars: data.demandsByClient.map((d) => ({ name: d.name, values: [d.value] })),
          },
        ]
      : []),
    {
      title: "Horas contratadas x horas gastas",
      series: ["Horas contratadas", "Horas gastas"],
      bars: data.clientHoursRanking.map((d) => ({
        name: d.name,
        values: [Number(d.contratadas) || 0, Number(d.gastas) || 0],
      })),
    },
  ]

  let y = 90
  for (const chart of charts) {
    if (y + CHART_HEIGHT > pageHeight - MARGIN) {
      doc.addPage()
      y = MARGIN
    }
    drawBarChart(doc, chart, MARGIN, y, pageWidth - MARGIN * 2, CHART_HEIGHT)
    y += CHART_HEIGHT + 24
  }

  doc.addPage()
  autoTable(doc, {
    head: [Object.keys(data.rows[0] ?? {})],
    body: data.rows.map((r) => Object.values(r).map((v) => String(displayValue(v)))),
    styles: { fontSize: 8 },
    margin: { left: MARGIN, right: MARGIN },
  })

  return Buffer.from(doc.output("arraybuffer")).toString("base64")
}

/** Horizontal bars (one row per name, one bar per series), labels on the left, values at the tips. */
function drawBarChart(
  doc: jsPDF,
  chart: { title: string; series: string[]; bars: Bar[]; colorByIndex?: boolean },
  x: number,
  y: number,
  width: number,
  height: number
) {
  doc.setDrawColor(226, 232, 240)
  doc.roundedRect(x, y, width, height, 6, 6)
  doc.setFontSize(11)
  doc.setTextColor(15, 23, 42)
  doc.text(chart.title, x + 12, y + 18)

  const legendY = y + 18
  if (chart.series.length > 1) {
    let lx = x + width - 12
    for (let i = chart.series.length - 1; i >= 0; i--) {
      const label = chart.series[i]
      doc.setFontSize(8)
      const w = doc.getTextWidth(label)
      lx -= w
      doc.setTextColor(71, 85, 105)
      doc.text(label, lx, legendY)
      const [r, g, b] = PALETTE[i % PALETTE.length]
      doc.setFillColor(r, g, b)
      doc.rect(lx - 12, legendY - 7, 8, 8, "F")
      lx -= 24
    }
  }

  const bars = chart.bars.slice(0, 15)
  if (bars.length === 0) {
    doc.setFontSize(9)
    doc.setTextColor(100, 116, 139)
    doc.text("Nenhum dado no período", x + 12, y + 44)
    return
  }
  const labelWidth = 150
  const top = y + 30
  const plotWidth = width - labelWidth - 60
  const rowHeight = (height - 40) / bars.length
  const barHeight = Math.max(3, Math.min(14, (rowHeight - 4) / chart.series.length))
  const max = Math.max(1, ...bars.flatMap((b) => b.values))

  bars.forEach((bar, index) => {
    const rowTop = top + index * rowHeight
    doc.setFontSize(8)
    doc.setTextColor(51, 65, 85)
    const label = doc.splitTextToSize(bar.name, labelWidth - 8)[0] ?? ""
    doc.text(label, x + 12, rowTop + rowHeight / 2 + 3)
    bar.values.forEach((value, s) => {
      const [r, g, b] = PALETTE[(chart.colorByIndex ? index : s) % PALETTE.length]
      const barY = rowTop + (rowHeight - barHeight * bar.values.length) / 2 + s * barHeight
      const barWidth = (value / max) * plotWidth
      doc.setFillColor(r, g, b)
      if (barWidth > 0) doc.rect(x + labelWidth, barY, barWidth, barHeight - 1, "F")
      doc.setFontSize(7)
      doc.setTextColor(71, 85, 105)
      doc.text(
        value.toLocaleString("pt-BR", { maximumFractionDigits: 2 }),
        x + labelWidth + barWidth + 4,
        barY + barHeight - 3
      )
    })
  })
}
