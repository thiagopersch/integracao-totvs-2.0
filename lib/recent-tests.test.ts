import { describe, expect, it } from "vitest"
import { addRecentTest } from "./recent-tests"

describe("addRecentTest", () => {
  it("never keeps secrets or personal data, even when asked to", () => {
    const form = { portalLink: "https://x", senha: "1", login: "2", cardNumber: "3", merchantKey: "4", useSsl: true }
    const [item] = addRecentTest([], form, ["portalLink", "senha", "login", "cardNumber", "merchantKey", "useSsl"])
    expect(item.values).toEqual({ portalLink: "https://x", useSsl: true })
  })

  it("moves a repeated test to the top instead of duplicating it", () => {
    const first = addRecentTest([], { a: "1" }, ["a"], "t1")
    const second = addRecentTest(first, { a: "2" }, ["a"], "t2")
    expect(addRecentTest(second, { a: "1" }, ["a"], "t3").map((i) => i.values.a)).toEqual(["1", "2"])
  })
})
