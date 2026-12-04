import { describe, expect, it } from "vitest"
import { loadXlsx, sheetHtml, styleSheet } from "./sheet-style"

describe("styleSheet", () => {
  it("styles header, zebra and empty cells, and survives writing", async () => {
    const XLSX = await loadXlsx()
    const sheet = styleSheet(XLSX.utils.aoa_to_sheet([["Nome", "Valor"], ["a", null], ["b", 2]]))
    expect(sheet.A1.v).toBe("NOME")
    expect(sheet.A1.s.fill.fgColor.rgb).toBe("EFF1F0")
    expect(sheet.B2.s.border.top.style).toBe("thin")
    expect(sheet.A3.s.fill.fgColor.rgb).toBe("F8FAF9")
    const book = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(book, sheet, "Dados")
    const out = XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer
    expect(out.byteLength).toBeGreaterThan(0)
  })
})

describe("sheetHtml", () => {
  it("escapes values and keeps line breaks inside the cell", () => {
    const html = sheetHtml(["Campo"], [["<a>\nb"], [1.5]])
    expect(html).toContain(">CAMPO</th>")
    expect(html).toContain('&lt;a&gt;<br style="mso-data-placement:same-cell">b')
    expect(html).toContain(">1,5</td>")
  })
})
