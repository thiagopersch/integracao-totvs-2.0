import { describe, expect, it } from "vitest"
import { initials } from "./initials"

describe("initials", () => {
  it("uses the first name and the last surname", () => {
    expect(initials("Tiago de Souza Persch")).toBe("TP")
    expect(initials("  ana   maria  ")).toBe("AM")
    expect(initials("Ana")).toBe("A")
    expect(initials("")).toBe("")
  })
})
