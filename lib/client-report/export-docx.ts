import type { Paragraph, Table } from "docx"
import { RB33_SIZE, packRb33Docx, rb33DocxKit } from "@/lib/ps-docs/rb33-kit/docx"
import { RB33_SECTION } from "@/lib/ps-docs/rb33-format"
import type { CodeStyle, StyleConfig } from "@/lib/ps-docs/types"
import type { ClientReport } from "./types"

/** .docx of the monthly report, in the RB-33 look (`rb33-kit`). */
export async function buildClientReportDocx(
  report: ClientReport,
  style: StyleConfig,
  codeStyle: CodeStyle
): Promise<Blob> {
  const kit = rb33DocxKit(style, codeStyle)
  const out: (Paragraph | Table)[] = [kit.title(report.title), kit.subtitle(report.subtitle)]

  for (const section of report.sections) {
    out.push(kit.h2(section.title))
    for (const block of section.blocks) {
      if ("label" in block && block.label) out.push(kit.label(block.label))
      if (block.kind === "text") out.push(kit.body(block.text))
      if (block.kind === "list") block.items.forEach((item) => out.push(kit.bullet([...kit.run(item)])))
      if (block.kind === "table") {
        out.push(
          kit.table(
            block.head,
            block.rows.map((r) => r.map((value) => [...kit.run(value, { size: RB33_SIZE.table })]))
          )
        )
      }
      if (block.kind === "code") out.push(...kit.code(block.code, block.lang))
    }
    out.push(kit.label(RB33_SECTION.notas), kit.body(" "))
  }

  return packRb33Docx(style, [out])
}
