import { beforeEach, describe, expect, it, vi } from "vitest"

const db = vi.hoisted(() => ({ findUnique: vi.fn(), update: vi.fn(), create: vi.fn() }))
vi.mock("@/lib/prisma", () => ({ prisma: { emailSettings: db } }))
vi.mock("@/lib/secret-box", () => ({
  encryptUserSecret: (plain: string) => {
    if (typeof plain !== "string") throw new Error("nothing to encrypt")
    return `enc(${plain})`
  },
}))

import { emailSettingsService } from "./email-settings.service"

const input = { host: "h", port: 587, user: "u", from: "a@b.com", enabled: true, contractAlertEmail: null }

describe("emailSettingsService.save", () => {
  beforeEach(() => vi.clearAllMocks())

  it("saves without a new password, keeping the stored one", async () => {
    db.findUnique.mockResolvedValue({ id: "1" })
    await emailSettingsService.save("org", input)
    expect(db.update.mock.calls[0][0].data).not.toHaveProperty("password")
    expect(db.create).not.toHaveBeenCalled()
  })

  it("encrypts the password on the first save", async () => {
    db.findUnique.mockResolvedValue(null)
    await emailSettingsService.save("org", { ...input, password: "s" })
    expect(db.create.mock.calls[0][0].data.password).toBe("enc(s)")
  })

  it("requires a password on the first save", async () => {
    db.findUnique.mockResolvedValue(null)
    await expect(emailSettingsService.save("org", input)).rejects.toThrow("Senha é obrigatória")
  })
})
