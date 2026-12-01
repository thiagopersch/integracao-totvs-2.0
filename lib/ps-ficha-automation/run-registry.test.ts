import { describe, expect, it } from "vitest"
import { MAX_RUNS_PER_USER, MAX_RUNS_TOTAL, reserveRunSlot } from "./run-registry"

describe("reserveRunSlot", () => {
  it("caps simultaneous runs per user and releases slots", () => {
    const held = Array.from({ length: MAX_RUNS_PER_USER }, () => reserveRunSlot("u1"))
    expect(held.every(Boolean)).toBe(true)
    expect(reserveRunSlot("u1")).toBeNull()

    held[0]!()
    held[0]!() // releasing twice must not free a second slot
    const again = reserveRunSlot("u1")
    expect(again).not.toBeNull()
    expect(reserveRunSlot("u1")).toBeNull()

    held[1]!()
    again!()
  })

  it("caps the total across users", () => {
    const releases: Array<() => void> = []
    for (let i = 0; i < MAX_RUNS_TOTAL; i++) {
      const release = reserveRunSlot(`user-${i}`)
      expect(release).not.toBeNull()
      releases.push(release!)
    }
    expect(reserveRunSlot("another-user")).toBeNull()
    releases.forEach((release) => release())
    expect(reserveRunSlot("another-user")).not.toBeNull()
  })
})
