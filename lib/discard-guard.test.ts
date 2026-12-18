import { describe, expect, it } from "vitest"
import { isDiscardButton, isEditRole, isSearchField } from "./discard-guard"

describe("isDiscardButton", () => {
  it("matches cancel/close labels exactly", () => {
    expect(isDiscardButton({ text: " Cancelar " })).toBe(true)
    expect(isDiscardButton({ text: "FECHAR" })).toBe(true)
    expect(isDiscardButton({ ariaLabel: "Fechar" })).toBe(true)
    // "Voltar" in a dialog is a wizard step back, not a discard.
    expect(isDiscardButton({ text: "Voltar" })).toBe(false)
    expect(isDiscardButton({ text: "Cancelar demanda" })).toBe(false)
    expect(isDiscardButton({ text: "Salvar" })).toBe(false)
  })

  it("never treats a submit button as discard, unless marked explicitly", () => {
    expect(isDiscardButton({ text: "Cancelar", type: "submit" })).toBe(false)
    expect(isDiscardButton({ text: "Salvar", explicit: true })).toBe(true)
  })
})

describe("isSearchField", () => {
  it("recognises search and filter boxes", () => {
    expect(isSearchField({ type: "search" })).toBe(true)
    expect(isSearchField({ placeholder: "Buscar registro ou dono..." })).toBe(true)
    expect(isSearchField({ ariaLabel: "Filtrar por nome" })).toBe(true)
    expect(isSearchField({ role: "searchbox" })).toBe(true)
  })

  it("leaves ordinary fields as edits", () => {
    expect(isSearchField({ type: "text", placeholder: "Nome do template" })).toBe(false)
    expect(isSearchField({})).toBe(false)
  })
})

describe("isEditRole", () => {
  it("knows which custom controls edit a value", () => {
    expect(isEditRole("checkbox")).toBe(true)
    expect(isEditRole("option")).toBe(true)
    expect(isEditRole("tab")).toBe(false)
    expect(isEditRole(null)).toBe(false)
  })
})
