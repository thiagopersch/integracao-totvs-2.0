import { describe, expect, it } from "vitest"
import { findMentions } from "./mentions"

const people = [
  { id: "1", name: "João Silva" },
  { id: "2", name: "Ana Souza" },
  { id: "3", name: "Ana Lima" },
]

describe("findMentions", () => {
  it("matches the full name, or a first name only when it is unambiguous", () => {
    expect(findMentions("@joao pode ver?", people)).toEqual(["1"])
    expect(findMentions("@Ana veja", people)).toEqual([])
    expect(findMentions("falar com @Ana Lima.", people)).toEqual(["3"])
  })

  it("ignores names without @ and longer words", () => {
    expect(findMentions("João disse @Joaozinho", people)).toEqual([])
  })
})
