import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ find: vi.fn(), upsert: vi.fn() }))

vi.mock("@/lib/prisma", () => ({ prisma: { aiSettings: { findUnique: mocks.find, upsert: mocks.upsert } } }))
vi.mock("@/lib/secret-box", () => ({
  encryptUserSecret: (v: string) => `enc:${v}`,
  decryptSecret: (v: string) => {
    if (!v.startsWith("enc:")) throw new Error("bad")
    return v.slice(4)
  },
}))

const { aiSettingsService } = await import("./ai-settings.service")

const stored = {
  provider: "GEMINI",
  model: "main",
  apiKey: "enc:g",
  enabled: true,
  timeoutSeconds: 120,
  retryAttempts: 3,
  fallbackModel: "lite",
  fallbackProvider: "ANTHROPIC",
  fallbackProviderModel: "claude",
  fallbackApiKey: "enc:a",
}
const input = { provider: "GEMINI" as const, model: "main", enabled: true, timeoutSeconds: 120 }

describe("aiSettingsService", () => {
  beforeEach(() => {
    mocks.find.mockReset().mockResolvedValue(stored)
    mocks.upsert.mockReset()
  })

  it("builds the backup routes in order", async () => {
    const config = await aiSettingsService.getClientConfig("org")
    expect(config?.fallbacks).toEqual([
      { provider: "GEMINI", model: "lite", apiKey: "g" },
      { provider: "ANTHROPIC", model: "claude", apiKey: "a" },
    ])
  })

  it("drops only the backup route whose key is unreadable", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {})
    mocks.find.mockResolvedValue({ ...stored, fallbackApiKey: "broken" })
    const config = await aiSettingsService.getClientConfig("org")
    expect(config?.fallbacks).toEqual([{ provider: "GEMINI", model: "lite", apiKey: "g" }])
  })

  it("keeps the backup settings a client doesn't send", async () => {
    await aiSettingsService.save("org", input)
    const { update } = mocks.upsert.mock.calls[0][0]
    expect(update.fallbackModel).toBeUndefined()
    expect(update.fallbackProvider).toBeUndefined()
    expect(update).not.toHaveProperty("fallbackApiKey")
  })

  it("discards the backup key when the backup provider is turned off", async () => {
    await aiSettingsService.save("org", { ...input, fallbackProvider: null })
    const { update } = mocks.upsert.mock.calls[0][0]
    expect(update).toMatchObject({ fallbackProvider: null, fallbackProviderModel: null, fallbackApiKey: null })
  })

  it("asks for a key when the backup provider changes", async () => {
    await expect(
      aiSettingsService.save("org", { ...input, fallbackProvider: "OPENAI", fallbackProviderModel: "gpt" })
    ).rejects.toThrow("chave de API do provedor reserva")
  })
})
