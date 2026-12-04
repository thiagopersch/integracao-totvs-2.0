import { describe, expect, it } from "vitest"
import { successRate } from "./rate"

describe("successRate", () => {
  it("keeps one decimal", () => expect(successRate(688, 9)).toBe(98.7))
  it("does not show 100% when there was a failure", () => expect(successRate(100000, 1)).toBe(99.9))
  it("is 100 without calls", () => expect(successRate(0, 0)).toBe(100))
})
