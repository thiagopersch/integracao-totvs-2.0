import { describe, expect, it } from "vitest"
import { DEFAULT_STYLE } from "@/lib/ps-docs/types"
import { buildClientReportDocx } from "./export-docx"
import { maskPayload } from "./mask"
import { clientReportToMarkdown, renderClientReportFragment, renderClientReportStandaloneHtml } from "./render"
import type { ClientReport } from "./types"

// Invented values, only shaped like the real ones.
const person = "Fulana Exemplo da Silva"
const email = "fulana@exemplo.test"
const cpf = "123.456.789-09"
const phone = "(11) 91234-5678"

describe("maskPayload", () => {
  it("hides personal and secret fields of a JSON return, keeping the rest", () => {
    const content = JSON.stringify({
      success: false,
      errors: `Pessoa Fulana já cadastrada com ${email}, CPF ${cpf}, fone ${phone}`,
      dados: { nome: person, token: "abc", codigo: 42 },
    })
    const { code, lang } = maskPayload(content, person)
    expect(lang).toBe("json")
    for (const secret of ["Fulana", "Silva", email, cpf, "91234", '"abc"']) expect(code).not.toContain(secret)
    expect(code).toContain("já cadastrada")
    expect(code).toContain('"codigo": 42')
  })

  it("hides the same fields in cut-off JSON, XML and query strings", () => {
    expect(maskPayload('{"nome":"Beltrano","status":"erro","cpf":"1234567').code).not.toMatch(/Beltrano|1234567/)
    const xml = maskPayload("<retorno><email>b@exemplo.test</email><senha>x1</senha><msg>falhou</msg></retorno>")
    expect(xml.lang).toBe("html")
    expect(xml.code).toContain("<senha>•••</senha>")
    expect(xml.code).toContain("<msg>falhou</msg>")
    expect(maskPayload("token=abc123&acao=salvar").code).toBe("token=•••&acao=salvar")
  })

  it("cuts a long return", () => {
    expect(maskPayload("x".repeat(5000)).code.length).toBeLessThan(1600)
  })
})

describe("monthly report rendering", () => {
  const report: ClientReport = {
    title: "Relatório mensal: <Cliente>",
    subtitle: "novembro de 2026",
    sections: [
      {
        id: "errors",
        title: "Erros da Rubeus",
        blocks: [
          { kind: "table", head: ["Erro", "Ocorrências"], rows: [["<script>a|b", "3"]] },
          { kind: "code", label: "Retorno", code: '{"a":1}', lang: "json" },
        ],
      },
    ],
  }

  it("escapes content in both HTML skins and in Markdown tables", () => {
    for (const html of [
      renderClientReportFragment(report, DEFAULT_STYLE, "claro"),
      renderClientReportStandaloneHtml(report, DEFAULT_STYLE, "escuro"),
    ]) {
      expect(html).not.toContain("<script>a")
      expect(html).toContain("&lt;script&gt;a|b")
    }
    expect(clientReportToMarkdown(report)).toContain("<script>a\\|b | 3 |")
  })

  it("builds a .docx in both code themes", async () => {
    for (const theme of ["claro", "escuro"] as const)
      expect((await buildClientReportDocx(report, DEFAULT_STYLE, theme)).size).toBeGreaterThan(1000)
  })
})
