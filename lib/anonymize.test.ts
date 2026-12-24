import { describe, expect, it } from "vitest"
import { anonymousIdentity } from "./anonymize"

describe("anonymousIdentity", () => {
  it("keeps nothing of the person and stays unique per record", () => {
    expect(anonymousIdentity("abcdef12-0000")).toEqual({
      name: "Titular removido abcdef12",
      email: "removido-abcdef12-0000@anonimizado.invalid",
    })
  })
})
