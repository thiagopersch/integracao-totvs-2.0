import * as XLSX from "xlsx"
import { authorizeRoute } from "@/lib/api-auth"
import { TABLE_LINK_HEADERS, tableLinkCsvHeader, tableLinkCsvLines } from "@/lib/totvs-table-links"
import { totvsTableLinksService, type TableLinkFilters } from "@/services/totvs-table-links.service"

export const maxDuration = 300

/**
 * Exports the table relationships in the GLINKSREL spreadsheet layout (MASTERTABLE, CHILDTABLE,
 * MASTERFIELD, CHILDFIELD), honouring the list filters: `?format=csv|xlsx&search=&masterTable=&childTable=`.
 * CSV is streamed.
 */
export async function GET(request: Request) {
  const { denied } = await authorizeRoute("totvs_table_links", "read")
  if (denied) return denied

  const url = new URL(request.url)
  const format = url.searchParams.get("format") === "xlsx" ? "xlsx" : "csv"
  const filters: TableLinkFilters = {
    search: url.searchParams.get("search") ?? undefined,
    masterTable: url.searchParams.get("masterTable") ?? undefined,
    childTable: url.searchParams.get("childTable") ?? undefined,
  }
  const fileName = `glinksrel-${new Date().toISOString().slice(0, 10)}.${format}`

  if (format === "xlsx") {
    const aoa: string[][] = [[...TABLE_LINK_HEADERS]]
    for await (const rows of totvsTableLinksService.iterate(filters))
      for (const r of rows) aoa.push([r.masterTable, r.childTable, r.masterField, r.childField])
    const sheet = XLSX.utils.aoa_to_sheet(aoa)
    sheet["!cols"] = [{ wch: 28 }, { wch: 28 }, { wch: 40 }, { wch: 40 }]
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, sheet, "Sheet")
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx", compression: true }) as Buffer
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    })
  }

  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        // BOM so Excel opens the accents correctly.
        controller.enqueue(encoder.encode("﻿" + tableLinkCsvHeader()))
        for await (const rows of totvsTableLinksService.iterate(filters))
          controller.enqueue(encoder.encode(tableLinkCsvLines(rows)))
      } catch (error) {
        controller.error(error)
        return
      }
      controller.close()
    },
  })
  return new Response(stream, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  })
}
