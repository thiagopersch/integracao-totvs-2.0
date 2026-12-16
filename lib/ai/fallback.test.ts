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
})
