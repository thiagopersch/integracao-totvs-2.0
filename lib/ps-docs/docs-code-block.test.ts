import { describe, expect, it } from "vitest"
import { docsCodeSlice } from "./docs-code-block"

describe("docsCodeSlice", () => {
  it("wraps the script in the code block markers, one paragraph per line", () => {
    const { resolved } = JSON.parse(JSON.parse(docsCodeSlice("\r\n  a()\r\nb()\r\n")).data)
    expect(resolved.dsl_spacers).toBe("  a()\nb()\n")
    const [code, paragraph] = resolved.dsl_styleslices
    expect(code.stsl_styles[0]).toEqual({ cos_l: "JavaScript" })
    expect(paragraph.stsl_styles.filter(Boolean)).toHaveLength(2)
    for (const s of resolved.dsl_styleslices) expect(s.stsl_styles).toHaveLength(resolved.dsl_spacers.length)
  })
})
