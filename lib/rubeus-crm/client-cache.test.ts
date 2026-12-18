import { beforeEach, describe, expect, it } from "vitest"
import { cacheClear, cacheGet, cacheRefreshers, cacheSet, CLIENT_CACHE_TTL_MS, resetClientCacheForTests } from "./client-cache"

describe("client cache", () => {
  beforeEach(() => resetClientCacheForTests())

  it("keeps a value for 30 minutes and then forgets it", () => {
    cacheSet("a:base", { x: 1 }, undefined, () => 1000)
    expect(cacheGet("a:base", () => 1000 + CLIENT_CACHE_TTL_MS - 1)).toEqual({ x: 1 })
    expect(cacheGet("a:base", () => 1000 + CLIENT_CACHE_TTL_MS)).toBeUndefined()
  })

  it("clears one contact's entries except the ones kept", () => {
    cacheSet("a:base", 1)
    cacheSet("a:reg:1", 2)
    cacheSet("b:base", 3)
    cacheClear("a:", (k) => k.includes(":reg:"))
    expect(cacheGet("a:base")).toBeUndefined()
    expect(cacheGet("a:reg:1")).toBe(2)
    expect(cacheGet("b:base")).toBe(3)
  })

  it("lists the refreshers of one kind, with a limit", () => {
    const f = async () => undefined
    cacheSet("a:reg:1", 1, f)
    cacheSet("a:reg:2", 1, f)
    cacheSet("a:log:1", 1, f)
    cacheSet("a:reg:3", 1)
    expect(cacheRefreshers("a:", ":reg:", 10)).toHaveLength(2)
    expect(cacheRefreshers("a:", ":reg:", 1)).toHaveLength(1)
    expect(cacheRefreshers("a:", ":log:", 10)).toHaveLength(1)
  })
})
