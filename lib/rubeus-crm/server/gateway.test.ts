import { beforeEach, describe, expect, it } from "vitest"
import { cached, resetGatewayForTests, scheduleForHost } from "./gateway"

describe("gateway", () => {
  beforeEach(() => resetGatewayForTests())

  it("runs calls to one host one at a time, spaced by the minimum gap", async () => {
    let t = 10_000
    const sleeps: number[] = []
    const clock = { now: () => t, sleep: async (ms: number) => { sleeps.push(ms); t += ms } }
    const order: number[] = []
    let inFlight = 0
    let maxInFlight = 0
    const job = (n: number) => async () => {
      inFlight++
      maxInFlight = Math.max(maxInFlight, inFlight)
      await Promise.resolve()
      order.push(n)
      inFlight--
      return n
    }
    const results = await Promise.all([1, 2, 3].map((n) => scheduleForHost("crm.test", job(n), 1000, clock)))
    expect(results).toEqual([1, 2, 3])
    expect(order).toEqual([1, 2, 3])
    expect(maxInFlight).toBe(1)
    expect(sleeps).toEqual([1000, 1000])
  })

  it("keeps going after a failed call", async () => {
    const clock = { now: () => 1e9, sleep: async () => undefined }
    await expect(scheduleForHost("h", async () => { throw new Error("x") }, 0, clock)).rejects.toThrow("x")
    await expect(scheduleForHost("h", async () => 7, 0, clock)).resolves.toBe(7)
  })

  it("answers identical requests from memory inside the TTL and forgets failures", async () => {
    let calls = 0
    const fn = async () => ++calls
    expect(await cached("k", 1000, fn, () => 0)).toBe(1)
    expect(await cached("k", 1000, fn, () => 500)).toBe(1)
    expect(await cached("k", 1000, fn, () => 2000)).toBe(2)
    await expect(cached("bad", 1000, async () => { throw new Error("no") })).rejects.toThrow()
    expect(await cached("bad", 1000, async () => "ok")).toBe("ok")
  })
})
