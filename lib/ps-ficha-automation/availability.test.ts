import { describe, expect, it } from "vitest"
import { automationUnavailableReason, AUTOMATION_UNAVAILABLE_MESSAGE } from "./availability"

describe("automationUnavailableReason", () => {
  it("is unavailable on Vercel without a Chromium", () => {
    expect(automationUnavailableReason({ VERCEL: "1" })).toBe(AUTOMATION_UNAVAILABLE_MESSAGE)
  })
  it("is available locally and in Docker", () => {
    expect(automationUnavailableReason({})).toBeNull()
    expect(automationUnavailableReason({ VERCEL: "1", PLAYWRIGHT_CHROMIUM_PATH: "/usr/bin/chromium" })).toBeNull()
  })
})
