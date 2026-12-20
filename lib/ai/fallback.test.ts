import { describe, expect, it, vi } from "vitest"
import { AiUnavailableError, withFallback } from "./fallback"
import type { AiClientConfig } from "./types"

const config: AiClientConfig = {
  provider: "GEMINI",
  model: "main",
  apiKey: "k",
  timeoutSeconds: 120,
  fallbacks: [
    { provider: "GEMINI", model: "lite", apiKey: "k" },
    { provider: "ANTHROPIC", model: "claude", apiKey: "other" },
  ],
}
const signal = () => new AbortController().signal
const fail = (status: number) => Object.assign(new Error(`status ${status}`), { status })

vi.spyOn(console, "warn").mockImplementation(() => {})

describe("withFallback", () => {
  it("walks backup model then backup provider while unavailable", async () => {
    const seen: string[] = []
    const result = await withFallback(config, signal(), async (route) => {
      seen.push(`${route.provider}/${route.model}/${route.apiKey}`)
      if (route.provider === "GEMINI") throw fail(503)
      return "ok"
    })
    expect(result).toBe("ok")
    expect(seen).toEqual(["GEMINI/main/k", "GEMINI/lite/k", "ANTHROPIC/claude/other"])
  })

  it("does not switch on errors another route would only hide", async () => {
    const run = vi.fn(async () => {
      throw fail(401)
    })
    await expect(withFallback(config, signal(), run)).rejects.toThrow("status 401")
    expect(run).toHaveBeenCalledTimes(1)
  })

  it("says the backups were tried when all of them fail", async () => {
    const run = vi.fn(async () => {
      throw fail(429)
    })
    await expect(withFallback(config, signal(), run)).rejects.toThrow("rotas reserva também foram tentadas")
    expect(run).toHaveBeenCalledTimes(3)
  })

  it("stays on the route once the answer started or the time is up", async () => {
    const run = vi.fn(async () => {
      throw fail(503)
    })
    await expect(withFallback(config, signal(), run, () => false)).rejects.toThrow(AiUnavailableError)
    await expect(withFallback(config, AbortSignal.abort(), run)).rejects.toThrow(AiUnavailableError)
    expect(run).toHaveBeenCalledTimes(2)
  })

  it("hands each route its own signal and moves on when only that route ran out of time", async () => {
    const slow: AiClientConfig = { ...config, routeTimeoutSeconds: 0.03 }
    const seen: string[] = []
    const result = await withFallback(slow, signal(), (route, routeSignal) => {
      seen.push(route.model)
      if (route.model !== "main") return Promise.resolve("ok")
      return new Promise((_, reject) => routeSignal.addEventListener("abort", () => reject(new Error("aborted"))))
    })
    expect(result).toBe("ok")
    expect(seen).toEqual(["main", "lite"])
  })

  it("does not rotate when the whole chain ran out of time", async () => {
    const slow: AiClientConfig = { ...config, routeTimeoutSeconds: 5 }
    const run = vi.fn(async () => {
      throw new Error("aborted")
    })
    await expect(withFallback(slow, AbortSignal.abort(), run)).rejects.toThrow("aborted")
    expect(run).toHaveBeenCalledTimes(1)
  })
})
