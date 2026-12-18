import { beforeEach, describe, expect, it, vi } from "vitest"

const { store, redisMock } = vi.hoisted(() => {
  const store = new Map<string, string>()
  return { store, redisMock: { get: vi.fn(async (k: string) => store.get(k) ?? null), set: vi.fn(async (k: string, v: string) => void store.set(k, v)) } }
})
vi.mock("@/lib/redis", () => ({ redis: redisMock }))
vi.mock("@/lib/secret-box", () => ({ encryptSecret: (s: string) => `enc:${Buffer.from(s).toString("base64")}`, decryptSecret: (s: string) => Buffer.from(s.slice(4), "base64").toString() }))

import { cacheKey, crmCached, resetCrmCacheForTests } from "./cache"

describe("crmCached", () => {
  beforeEach(() => {
    store.clear()
    resetCrmCacheForTests()
    redisMock.get.mockClear()
    redisMock.set.mockClear()
  })

  it("hashes the key: no id appears in clear", () => {
    expect(cacheKey(["screen", "org", "12345"])).toMatch(/^crm:v1:[0-9a-f]{64}$/)
    expect(cacheKey(["screen", "org", "12345"])).not.toContain("12345")
  })

  it("loads once and serves the next read from the cache", async () => {
    const load = vi.fn(async () => ({ n: 1 }))
    expect(await crmCached(["a"], load)).toEqual({ n: 1 })
    expect(await crmCached(["a"], load)).toEqual({ n: 1 })
    expect(load).toHaveBeenCalledTimes(1)
  })

  it("stores the value encrypted in Redis with a 30 minute expiry", async () => {
    await crmCached(["a"], async () => ({ nome: "Fulano" }))
    const [key, value, opts] = redisMock.set.mock.calls[0] as unknown as [string, string, { ex: number }]
    expect(key).toBe(cacheKey(["a"]))
    expect(value.startsWith("enc:")).toBe(true)
    expect(value).not.toContain("Fulano")
    expect(opts.ex).toBe(1800)
  })

  it("serves from Redis when this process has nothing", async () => {
    await crmCached(["a"], async () => ({ n: 1 }))
    resetCrmCacheForTests()
    const load = vi.fn(async () => ({ n: 2 }))
    expect(await crmCached(["a"], load)).toEqual({ n: 1 })
    expect(load).not.toHaveBeenCalled()
  })

  it("force reloads and replaces what was kept", async () => {
    await crmCached(["a"], async () => ({ n: 1 }))
    expect(await crmCached(["a"], async () => ({ n: 2 }), { force: true })).toEqual({ n: 2 })
    expect(await crmCached(["a"], async () => ({ n: 3 }))).toEqual({ n: 2 })
  })

  it("expires after the ttl", async () => {
    let t = 0
    const now = () => t
    await crmCached(["a"], async () => 1, { now, ttlMs: 1000 })
    t = 1001
    store.clear() // Redis expires the key by itself (EX)
    expect(await crmCached(["a"], async () => 2, { now, ttlMs: 1000 })).toBe(2)
  })

  it("does not cache failures, and a broken Redis behaves as a miss", async () => {
    await expect(crmCached(["a"], async () => { throw new Error("x") })).rejects.toThrow("x")
    redisMock.get.mockRejectedValueOnce(new Error("down"))
    redisMock.set.mockRejectedValueOnce(new Error("down"))
    expect(await crmCached(["b"], async () => 7)).toBe(7)
  })
})
