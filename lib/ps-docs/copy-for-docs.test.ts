import { describe, expect, it } from "vitest"
import { toDocsHtml } from "./copy-for-docs"
import { codeBlockHtml } from "./code-highlight"
import { rb33Code, rb33Ctx, rb33Label } from "./rb33-kit/html"
import { RB33_DOCX, RB33_SIZE } from "./rb33-kit/docx"
import { DEFAULT_STYLE } from "./types"

const c = rb33Ctx("inline", DEFAULT_STYLE)

describe("toDocsHtml", () => {
  it("upper-cases what relied on text-transform, keeping entities", () => {
    expect(toDocsHtml(rb33Label(c, "Lógica & ação"))).toContain(">LÓGICA &amp; AÇÃO<")
  })

  it("turns line breaks into <br> where white-space mattered", () => {
    expect(toDocsHtml(`<p${c.a("body")}>a\nb</p>`)).toContain("a<br>b")
  })

  it("boxes light and dark code so the background survives, keeping indentation", () => {
    for (const code of [rb33Code(c, "if (a) {\n  b()\n}", "javascript"), codeBlockHtml("if (a) {\n  b()\n}", "javascript")]) {
      const out = toDocsHtml(code)
      expect(out.startsWith("<table")).toBe(true)
      expect(out).toContain("<br>")
      expect(out).toContain("  ")
      expect(out).not.toMatch(/<pre|<code|var\(/)
    }
  })

  it("pastes one line per source line, even with CRLF scripts", () => {
    for (const code of [rb33Code(c, "\r\na()\r\nb()\r\n", "javascript"), rb33Code(rb33Ctx("inline", DEFAULT_STYLE, "escuro"), "\r\na()\r\nb()\r\n", "javascript")]) {
      const out = toDocsHtml(code)
      expect(out.match(/<br>/g)).toHaveLength(1)
      expect(out).not.toMatch(/\r|white-space|Consolas/)
      expect(out).toContain("font-family:'Roboto Mono';")
    }
  })

  it("boxes the hidden group, nested divs included", () => {
    const out = toDocsHtml(`<div${c.a("hiddenGroup")}><div${c.a("hiddenTitle")}>T</div></div><p>depois</p>`)
    expect(out).toMatch(/^<table.*>T<\/div><\/td><\/tr><\/tbody><\/table><p>depois<\/p>$/)
  })
})

describe("reference look", () => {
  it("inline and .docx use the sizes and colors of the standalone page", () => {
    expect(c.a("h1")).toContain("color:#191c1c;font-size:21pt")
    expect(c.a("h2")).toContain("font-size:13.5pt;font-weight:500")
    expect(RB33_SIZE.h1).toBe(42)
    expect(RB33_DOCX.text).toBe("191c1c")
  })
})
