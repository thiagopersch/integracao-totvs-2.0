import { beforeEach, describe, expect, it, vi } from "vitest"

const db = vi.hoisted(() => ({
  findMany: vi.fn(),
  findFirst: vi.fn(),
  aggregate: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
}))

vi.mock("@/lib/prisma", () => ({
  prisma: { aiAssistantConfig: db, $transaction: (ops: unknown[]) => Promise.all(ops) },
}))
vi.mock("@/lib/secret-box", () => ({
  // Strict like node:crypto: a missing value throws instead of being encrypted.
  encryptUserSecret: (v: string) => {
    if (typeof v !== "string") throw new TypeError('The "data" argument must be of type string')
    return `enc:${v}`
  },
  decryptSecret: (v: string) => {
    if (!v.startsWith("enc:")) throw new Error("bad")
    return v.slice(4)
  },
}))

const { aiSettingsService, needsVerification } = await import("./ai-settings.service")

const row = (over: Record<string, unknown> = {}) => ({
  id: "a1",
  provider: "GEMINI",
  model: "main",
  apiKey: "enc:g",
  isActive: true,
  priority: 0,
  timeoutSeconds: 60,
  retryAttempts: 3,
  lastCheckedAt: new Date(),
  lastError: null,
  createdAt: new Date(),
  ...over,
})
const fields = { provider: "GEMINI" as const, model: "main", timeoutSeconds: 60, retryAttempts: 3 }

beforeEach(() => {
  Object.values(db).forEach((fn) => fn.mockReset())
})

describe("getClientConfig", () => {
  it("makes the first active assistant the primary and the others the backups, in order", async () => {
    db.findMany.mockResolvedValue([
      row({ id: "a1", model: "main", timeoutSeconds: 60 }),
      row({ id: "a2", model: "lite", timeoutSeconds: 30, retryAttempts: 1 }),
      row({ id: "a3", provider: "ANTHROPIC", model: "claude", apiKey: "enc:a", timeoutSeconds: 90 }),
    ])
    const config = await aiSettingsService.getClientConfig("org")
    expect(config).toMatchObject({ provider: "GEMINI", model: "main", apiKey: "g", routeTimeoutSeconds: 60, retryAttempts: 3 })
    expect(config?.fallbacks).toEqual([
      { provider: "GEMINI", model: "lite", apiKey: "g", retryAttempts: 1, routeTimeoutSeconds: 30 },
      { provider: "ANTHROPIC", model: "claude", apiKey: "a", retryAttempts: 3, routeTimeoutSeconds: 90 },
    ])
    // The chain may use every route's time (60 + 30 + 90).
    expect(config?.timeoutSeconds).toBe(180)
    expect(db.findMany.mock.calls[0][0].where).toMatchObject({ organizationId: "org", isActive: true })
  })

  it("caps the chain at the platform limit and is off without active assistants", async () => {
    db.findMany.mockResolvedValue([row({ timeoutSeconds: 200 }), row({ id: "a2", model: "x", timeoutSeconds: 200 })])
    expect((await aiSettingsService.getClientConfig("org"))?.timeoutSeconds).toBe(280)
    db.findMany.mockResolvedValue([])
    expect(await aiSettingsService.getClientConfig("org")).toBeNull()
  })

  it("drops only the assistant whose key is unreadable", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {})
    db.findMany.mockResolvedValue([row({ apiKey: "broken" }), row({ id: "a2", model: "lite" })])
    const config = await aiSettingsService.getClientConfig("org")
    expect(config?.model).toBe("lite")
    expect(config?.fallbacks).toEqual([])
    db.findMany.mockResolvedValue([row({ apiKey: "broken" })])
    await expect(aiSettingsService.getClientConfig("org")).rejects.toThrow("chave de API salva")
  })
})

describe("needsVerification", () => {
  const saved = { provider: "GEMINI" as const, model: "main" }
  it("asks for a test for a new assistant, another model/provider or a typed key", () => {
    expect(needsVerification(null, fields)).toBe(true)
    expect(needsVerification(saved, { ...fields, model: "other" })).toBe(true)
    expect(needsVerification(saved, { ...fields, provider: "OPENAI" })).toBe(true)
    expect(needsVerification(saved, { ...fields, apiKey: "new" })).toBe(true)
  })
  it("does not when only the limits change", () => {
    expect(needsVerification(saved, { ...fields, model: " main " })).toBe(false)
  })
})

describe("create", () => {
  it("reuses the saved key of the same provider when none is typed, at the end of the rotation", async () => {
    db.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ apiKey: "enc:g" })
    db.aggregate.mockResolvedValue({ _max: { priority: 2 } })
    db.create.mockResolvedValue(row())
    await aiSettingsService.create({ ...fields, model: "lite", isActive: true }, "org")
    expect(db.create.mock.calls[0][0].data).toMatchObject({ organizationId: "org", model: "lite", apiKey: "enc:g", priority: 3 })
  })

  it("asks for a key when the provider has none yet, and refuses a duplicate", async () => {
    db.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(null)
    await expect(aiSettingsService.create({ ...fields, isActive: true }, "org")).rejects.toThrow("chave de API do provedor")
    db.findFirst.mockResolvedValueOnce({ id: "x" })
    await expect(aiSettingsService.create({ ...fields, apiKey: "k", isActive: true }, "org")).rejects.toThrow("Já existe")
  })
})

describe("update", () => {
  it("keeps the saved key when only the model changes", async () => {
    db.findFirst.mockResolvedValueOnce(row()).mockResolvedValueOnce(null)
    db.update.mockResolvedValue(row({ model: "pro" }))
    await aiSettingsService.update("a1", { ...fields, model: "pro", isActive: true }, "org")
    const { data } = db.update.mock.calls[0][0]
    expect(data).not.toHaveProperty("apiKey")
    // A different model: the last test says nothing about it any more.
    expect(data).toMatchObject({ model: "pro", lastCheckedAt: null, lastError: null })
  })

  it("keeps the last test when nothing the provider sees changed", async () => {
    db.findFirst.mockResolvedValueOnce(row()).mockResolvedValueOnce(null)
    db.update.mockResolvedValue(row())
    await aiSettingsService.update("a1", { ...fields, timeoutSeconds: 90, isActive: false }, "org")
    expect(db.update.mock.calls[0][0].data).not.toHaveProperty("lastCheckedAt")
  })

  it("needs a key of the new provider when the provider changes", async () => {
    db.findFirst.mockResolvedValueOnce(row()).mockResolvedValueOnce(null).mockResolvedValueOnce(null)
    await expect(aiSettingsService.update("a1", { ...fields, provider: "OPENAI", isActive: true }, "org")).rejects.toThrow("Ao trocar o provedor")
  })
})

describe("move", () => {
  it("swaps with the neighbour and renumbers the rotation", async () => {
    db.findMany.mockResolvedValue([{ id: "a" }, { id: "b" }, { id: "c" }])
    db.update.mockResolvedValue({})
    await aiSettingsService.move("c", "up", "org")
    expect(db.update.mock.calls.map(([args]) => [args.where.id, args.data.priority])).toEqual([
      ["a", 0],
      ["c", 1],
      ["b", 2],
    ])
  })

  it("does nothing past either end", async () => {
    db.findMany.mockResolvedValue([{ id: "a" }, { id: "b" }])
    await aiSettingsService.move("a", "up", "org")
    await aiSettingsService.move("b", "down", "org")
    expect(db.update).not.toHaveBeenCalled()
  })
})

describe("routeForTest", () => {
  it("uses the typed key, else the saved key of the same provider, else another assistant's", async () => {
    expect((await aiSettingsService.routeForTest({ ...fields, apiKey: "typed" }, "org")).apiKey).toBe("typed")

    db.findFirst.mockResolvedValueOnce({ provider: "GEMINI", apiKey: "enc:own" })
    expect((await aiSettingsService.routeForTest({ ...fields, id: "a1" }, "org")).apiKey).toBe("own")

    db.findFirst.mockResolvedValueOnce({ provider: "GEMINI", apiKey: "enc:own" }).mockResolvedValueOnce({ apiKey: "enc:openai" })
    const route = await aiSettingsService.routeForTest({ ...fields, provider: "OPENAI", id: "a1" }, "org")
    expect(route).toMatchObject({ provider: "OPENAI", apiKey: "openai", routeTimeoutSeconds: 60 })
  })

  it("asks for a key when there is none to use", async () => {
    db.findFirst.mockResolvedValue(null)
    await expect(aiSettingsService.routeForTest(fields, "org")).rejects.toThrow("Informe a chave")
  })
})
