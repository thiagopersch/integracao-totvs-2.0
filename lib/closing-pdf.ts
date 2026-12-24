import jsPDF from "jspdf"
import autoTable from "jspdf-autotable"
import { closingTotal, type ClosingRow } from "@/lib/contract-closing"
import { formatHours } from "@/lib/contract-usage"
import { formatCurrency } from "@/utils/format"

const MARGIN = 40
const day = (iso: string) => iso.split("-").reverse().join("/")

/** The document a client approves: hours, amounts, the demands of the month and a signature line. */
export function downloadClosingPdf(row: ClosingRow, monthLabel: string) {
  const doc = new jsPDF({ unit: "pt" })
  const width = doc.internal.pageSize.getWidth()
  doc.setFontSize(16)
  doc.text(`Fechamento de ${monthLabel}`, MARGIN, 44)
  doc.setFontSize(11)
  doc.text(row.clientName, MARGIN, 62)

  const total = closingTotal(row)
  autoTable(doc, {
    startY: 76,
    theme: "plain",
    styles: { fontSize: 10, cellPadding: 2 },
    columnStyles: { 1: { halign: "right" } },
    body: [
      [row.closedScope ? "Horas disponíveis no escopo" : "Horas disponíveis no mês", formatHours(row.availableHours)],
      ["Horas utilizadas no mês", formatHours(row.usedHours)],
      ["Horas excedentes", formatHours(row.excessHours)],
      ["Valor mensal do contrato", formatCurrency(row.monthlyValue)],
      ...(row.excessHours > 0 ? [["Valor da hora excedente", row.excessHourValue == null ? "A combinar" : formatCurrency(row.excessHourValue)]] : []),
      [{ content: "Total", styles: { fontStyle: "bold" } }, { content: total == null ? "A combinar" : formatCurrency(total), styles: { fontStyle: "bold" } }],
    ],
  })

  autoTable(doc, {
    startY: (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 16,
    head: [["Data", "Demanda", "Analistas", "Situação", "Tempo"]],
    body: row.demands.map((d) => [day(d.date), d.name, d.analysts, d.status, formatHours(d.minutes / 60)]),
    styles: { fontSize: 8 },
    columnStyles: { 0: { cellWidth: 56 }, 4: { halign: "right", cellWidth: 46 } },
  })

  let y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 60
  if (y > doc.internal.pageSize.getHeight() - 40) {
    doc.addPage()
    y = 80
  }
  doc.setFontSize(10)
  doc.line(MARGIN, y, width / 2 - 10, y)
  doc.text("Aprovado por", MARGIN, y + 14)
  doc.line(width / 2 + 10, y, width - MARGIN, y)
  doc.text("Data", width / 2 + 10, y + 14)

  doc.save(`fechamento-${row.clientName.replace(/[^\p{L}\p{N}]+/gu, "-")}-${monthLabel.replace("/", "-")}.pdf`)
}
