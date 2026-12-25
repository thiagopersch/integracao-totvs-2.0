import { describe, expect, it } from "vitest"
import { rememberClient } from "./rubeus-remembered"

describe("rememberClient", () => {
  const saved = { clientId: "a", accountId: "acc", idPortal: "1", idPs: "2" }
  it("keeps everything for the same client", () => expect(rememberClient(saved, "a")).toBe(saved))
  it("keeps only the account for another one", () => expect(rememberClient(saved, "b")).toEqual({ clientId: "b", accountId: "acc" }))
})
