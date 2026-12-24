import { describe, expect, it } from "vitest"
import { soapCurl, tablesAsSheet } from "./soap-curl"

describe("soap export", () => {
  it("quotes the shell arguments and never carries credentials", () => {
    const command = soapCurl("https://rm/ws", "urn:x", "<a>O'Neil</a>")
    expect(command).toContain(`--data-binary '<a>O'\\''Neil</a>'`)
    expect(command).toContain("-u 'USUARIO:SENHA'")
  })
  it("merges tables under one header", () => {
    expect(tablesAsSheet([{ name: "A", columns: ["x"], rows: [{ x: "1" }] }, { name: "B", columns: ["y"], rows: [{ y: "2" }] }])).toEqual({
      headers: ["Tabela", "x", "y"],
      rows: [["A", "1", ""], ["B", "", "2"]],
    })
    expect(tablesAsSheet([{ name: "A", columns: ["x"], rows: [{ x: "1" }] }]).headers).toEqual(["x"])
  })
})
