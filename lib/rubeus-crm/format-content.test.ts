import { describe, expect, it } from "vitest"
import { formatContent, isRichContent, maskJson, maskSecrets, plainPreview } from "./format-content"

describe("maskSecrets / maskJson", () => {
  it("masks header, query and json secrets", () => {
    expect(maskSecrets("X-Rubeus-Secret:abc123def")).toBe("X-Rubeus-Secret:********")
    expect(maskSecrets("https://x.test/mp/collect?api_secret=zzz&measurement_id=G-1")).toBe("https://x.test/mp/collect?api_secret=********&measurement_id=G-1")
    expect(maskSecrets('{"token": "abc", "ok": 1}')).toBe('{"token": "********", "ok": 1}')
  })
  it("masks values under secret-looking keys, deeply", () => {
    expect(maskJson({ a: { senha: "x", nome: "y" }, list: [{ Token: "t" }] })).toEqual({ a: { senha: "********", nome: "y" }, list: [{ Token: "********" }] })
  })
})

describe("formatContent", () => {
  it("reads label/value pairs and strips tags", () => {
    const blocks = formatContent("<p><b>Etapa: </b>Inscrito &gt; Pago<br><b>Curso: </b>Medicina</p><script>alert(1)</script>")
    expect(blocks).toEqual([
      { kind: "pair", label: "Etapa", value: "Inscrito > Pago" },
      { kind: "pair", label: "Curso", value: "Medicina" },
      { kind: "text", text: "alert(1)" },
    ])
  })
  it("finds JSON inside quotes, formats it and masks secrets", () => {
    const [b] = formatContent(`<p><b>Dados:</b>'{"fields":[{"name":"a","value":"1"}],"api_secret":"s3"}'</p>`)
    expect(b.kind).toBe("json")
    if (b.kind === "json") {
      expect(b.label).toBe("Dados")
      expect(JSON.parse(b.json)).toEqual({ fields: [{ name: "a", value: "1" }], api_secret: "********" })
    }
  })
  it("masks a secret header in plain text", () => {
    const blocks = formatContent("<p><b>Cabeçalho:</b> 'X-Rubeus-Secret:abc\", \"Content-Type: application/json'</p>")
    expect(JSON.stringify(blocks)).not.toContain("abc")
  })
  it("is empty for nothing", () => {
    expect(formatContent(null)).toEqual([])
    expect(formatContent("")).toEqual([])
  })
})

describe("isRichContent / plainPreview", () => {
  it("flags html, json and long text", () => {
    expect(isRichContent("<p>x</p>")).toBe(true)
    expect(isRichContent('{"a":1}')).toBe(true)
    expect(isRichContent("curto")).toBe(false)
    expect(isRichContent("a".repeat(200))).toBe(true)
    expect(isRichContent(null)).toBe(false)
  })
  it("makes a single short line", () => {
    expect(plainPreview("<p><b>Etapa: </b>A</p><p><b>Curso: </b>B</p>")).toBe("Etapa: A · Curso: B")
    expect(plainPreview("x".repeat(300), 10)).toBe("xxxxxxxxxx…")
  })
})
