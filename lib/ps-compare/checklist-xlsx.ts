import { summarize, toChecklistRows } from "@/lib/ps-compare/compare"
import { STATUS_LABELS } from "@/lib/ps-compare/labels"
import type { CompareResult, CompareStatus } from "@/lib/ps-compare/types"
import { slugify } from "@/lib/ps-docs/download-utils"
import { loadXlsx, styleSheet } from "@/lib/sheet-style"

export const STATUSES: CompareStatus[] = ["diferente", "so_a", "so_b", "igual"]

export const compareFileName = (result: CompareResult) =>
  `comparativo-${slugify(result.a.processo) || result.a.idPs}-x-${slugify(result.b.processo) || result.b.idPs}.xlsx`

/** "Comparar processos" spreadsheet (summary + checklist), with the items already marked as adjusted. */
export async function buildCompareWorkbook(result: CompareResult, checked: ReadonlySet<string>): Promise<ArrayBuffer> {
  const summary = summarize(result)
  const allRows = toChecklistRows(result)
  const pendingRows = allRows.filter((r) => r.status !== "igual")
  const doneCount = pendingRows.filter((r) => checked.has(r.id)).length
  const XLSX = await loadXlsx()
  const resumo: (string | number)[][] = [
    ["", "PS A (referência)", "PS B (a ajustar)"],
    ["Portal", result.a.portal, result.b.portal],
    ["Processo seletivo", result.a.processo, result.b.processo],
    ["ID PS", result.a.idPs, result.b.idPs],
    [],
    ["Tipo", ...STATUSES.map((s) => STATUS_LABELS[s])],
    ...Object.entries(summary.porTipo).map(([tipo, c]) => [tipo, ...STATUSES.map((s) => c[s])]),
    ["Total", ...STATUSES.map((s) => summary[s])],
    [],
    ["Itens do checklist", pendingRows.length],
    ["Ajustados", doneCount],
  ]
  const header = ["Ajustado", "Status", "Tipo", "Caminho", "Elemento", "Propriedade", "Valor em A", "Valor em B"]
  const data = allRows.map((r) => [r.status === "igual" ? "-" : checked.has(r.id) ? "Sim" : "Não", STATUS_LABELS[r.status], r.tipo, r.caminho, r.elemento, r.propriedade, r.valorA, r.valorB])
  const sheet = XLSX.utils.aoa_to_sheet([header, ...data])
  sheet["!cols"] = header.map((h, i) => ({ wch: Math.min(70, Math.max(h.length, ...data.map((r) => String(r[i] ?? "").length)) + 2) }))
  if (sheet["!ref"]) sheet["!autofilter"] = { ref: sheet["!ref"] }
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, styleSheet(XLSX.utils.aoa_to_sheet(resumo)), "Resumo")
  XLSX.utils.book_append_sheet(workbook, styleSheet(sheet), "Checklist")
  const out = XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer
  return out
}
