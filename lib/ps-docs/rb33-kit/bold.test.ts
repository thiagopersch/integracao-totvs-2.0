import { describe, expect, it } from "vitest"
import { DEFAULT_STYLE } from "@/lib/ps-docs/types"
import { boldHtml, boldSegments, stripBold } from "./bold"
import { rb33DocxKit } from "./docx"

describe("markdown bold in documentations", () => {
  it("turns the marks into <strong> in text only", () => {
    expect(boldHtml("<li>formato **COLIGADA-IDPS** via **:CODINSCRICAO**.</li>")).toBe(
      "<li>formato <strong>COLIGADA-IDPS</strong> via <strong>:CODINSCRICAO</strong>.</li>"
    )
  })

  it("keeps code blocks, attributes and lone asterisks as written", () => {
    const html = '<pre><code>-- **x**</code></pre><code data-lang="sql">**y**</code><p title="**z**">SELECT 2 ** 3</p>'
    expect(boldHtml(html)).toBe(html)
  })

  it("strips the marks where the text is already highlighted", () => {
    expect(stripBold("Etapa **Dados**\nPasso")).toBe("Etapa Dados\nPasso")
    expect(boldSegments("a **b**")).toEqual([
      { text: "a ", bold: false },
      { text: "b", bold: true },
    ])
  })

  it("splits docx runs, except in monospace text", () => {
    const { run } = rb33DocxKit(DEFAULT_STYLE)
    expect(run("Ensino **Superior**")).toHaveLength(2)
    expect(run("2 **x**", { mono: true })).toHaveLength(1)
  })
})
