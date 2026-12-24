import { describe, expect, it } from "vitest"
import { digestText, readEmailPreference } from "./email-preferences"

describe("email preferences", () => {
  it("defaults to sending everything at once", () => {
    expect(readEmailPreference(undefined)).toEqual({ muted: [], digest: false })
    expect(readEmailPreference({ muted: ["SOAP_FAILED", 3], digest: "yes" })).toEqual({ muted: ["SOAP_FAILED"], digest: false })
  })

  it("lists each notification in the digest", () => {
    expect(digestText([{ title: "A", body: "b" }, { title: "C", body: "d" }])).toBe("• A\nb\n\n• C\nd")
  })
})
