import { loadXlsx, styleSheet } from "@/lib/sheet-style"

/** A one-sheet workbook as the web tools export it (auto width + filter), in base64 for the app. */
export async function rowsToXlsx(rows: Record<string, unknown>[], sheetName: string): Promise<string> {
  const XLSX = await loadXlsx()
  const sheet = XLSX.utils.json_to_sheet(rows)
  const headers = Object.keys(rows[0] ?? {})
  sheet["!cols"] = headers.map((h) => ({ wch: Math.min(60, Math.max(h.length, ...rows.map((r) => String(r[h] ?? "").length)) + 2) }))
  if (sheet["!ref"]) sheet["!autofilter"] = { ref: sheet["!ref"] }
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, styleSheet(sheet), sheetName)
  return Buffer.from(XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer).toString("base64")
}
