import { describe, expect, it } from "vitest"
import { categoryTicks, nameAxis, valueAxisWidth } from "./chart-axis"

describe("chart-axis", () => {
  it("keeps every label when they fit", () => {
    expect(categoryTicks(7, 5, 480)).toEqual({ slanted: false, every: 1 })
  })

  it("slants and thins a month of days in half a desktop screen", () => {
    expect(categoryTicks(30, 5, 400)).toEqual({ slanted: true, every: 2 })
  })

  it("sizes the value axis to the longest label", () => {
    expect(valueAxisWidth(["0", "R$ 10.153"])).toBe(75)
    expect(valueAxisWidth(["5"])).toBe(36)
  })

  it("gives client names more room on wider charts", () => {
    expect(nameAxis(30, 800).maxChars).toBeGreaterThan(nameAxis(30, 340).maxChars)
  })
})
