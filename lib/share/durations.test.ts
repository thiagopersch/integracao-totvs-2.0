import { describe, expect, it } from "vitest"
import { expiresAtFor, getShareDuration, SHARE_DURATION_KEYS, shareDurationLabel } from "@/lib/share/durations"

const NOW = new Date("2026-03-10T12:00:00.000Z")
const MINUTE = 60_000

describe("share durations", () => {
  it("offers exactly the requested presets", () => {
    expect([...SHARE_DURATION_KEYS]).toEqual(["15m", "30m", "1h", "6h", "12h", "1w", "1M", "forever"])
  })

  it.each([
    ["15m", 15 * MINUTE],
    ["30m", 30 * MINUTE],
    ["1h", 60 * MINUTE],
    ["6h", 6 * 60 * MINUTE],
    ["12h", 12 * 60 * MINUTE],
    ["1w", 7 * 24 * 60 * MINUTE],
    ["1M", 30 * 24 * 60 * MINUTE],
  ])("%s expires %d ms from now", (key, ms) => {
    expect(expiresAtFor(key, NOW)?.getTime()).toBe(NOW.getTime() + ms)
  })

  it("never expires for 'forever'", () => {
    expect(expiresAtFor("forever", NOW)).toBeNull()
  })

  it("refuses an unknown preset", () => {
    expect(() => expiresAtFor("2d", NOW)).toThrow()
    expect(getShareDuration("2d")).toBeUndefined()
  })

  it("labels presets in pt-BR", () => {
    expect(shareDurationLabel("1w")).toBe("1 semana")
    expect(shareDurationLabel("forever")).toBe("Para sempre")
    expect(shareDurationLabel(null)).toBe("Personalizada")
  })
})
