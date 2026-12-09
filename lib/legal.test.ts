import { describe, expect, it } from "vitest"
import { legalDocumentSchema } from "@/schemas/legal-document.schema"
import { LEGAL_DEFAULTS, publicLegalPath, resolveLegalText } from "./legal"

describe("legal texts", () => {
  it("keeps the fixed texts at the root and puts the others under /legal", () => {
    expect(publicLegalPath("termos")).toBe("/termos")
    expect(publicLegalPath("cookies")).toBe("/legal/cookies")
  })

  it("prefers the saved text, falls back for fixed addresses only", () => {
    const saved = { slug: "termos", title: "Novo", content: "x", updatedAt: new Date() }
    expect(resolveLegalText("termos", saved)).toBe(saved)
    expect(resolveLegalText("termos", null)).toBe(LEGAL_DEFAULTS.termos)
    expect(resolveLegalText("cookies", null)).toBeNull()
  })

  it("only accepts clean addresses", () => {
    const base = { title: "Cookies", content: "texto", status: true }
    expect(legalDocumentSchema.safeParse({ ...base, slug: "politica-de-cookies" }).success).toBe(true)
    for (const slug of ["Cookies", "a b", "../x", "-a", "ç", ""]) {
      expect(legalDocumentSchema.safeParse({ ...base, slug }).success).toBe(false)
    }
  })
})
