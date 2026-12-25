import { beforeEach, describe, expect, it, vi } from "vitest"

const settings = vi.fn()
const template = vi.fn()
const log = vi.fn()
const send = vi.fn()

vi.mock("@/lib/prisma", () => ({ prisma: { whatsAppSettings: { findUnique: () => settings() }, emailLog: { create: log } } }))
vi.mock("@/lib/secret-box", () => ({ decryptSecret: (v: string) => v, encryptSecret: (v: string) => v }))
vi.mock("@/lib/integration-config", () => ({ getIntegrationConfig: async () => ({ timeoutMs: 1000 }) }))
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn() } }))
vi.mock("@/services/message-render.service", () => ({ messageRenderService: { baseVars: async () => ({}) } }))
vi.mock("@/services/message-template.service", () => ({ messageTemplateService: { findActive: () => template() } }))
vi.mock("@/lib/whatsapp/cloud", async (actual) => ({ ...(await actual<typeof import("@/lib/whatsapp/cloud")>()), callCloudApi: send }))

const { whatsappService } = await import("./whatsapp.service")
const config = { organizationId: "o", enabled: true, phoneNumberId: "1", accessToken: "t", templateName: null, sendToClient: false, alertPhone: "69999990000" }
const client = { id: "c", phone: "(69) 98888-0000" }
const notify = () => whatsappService.notify("o", "CONTRACT_USAGE", { clientName: "Escola" }, client)

describe("whatsapp notify", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    settings.mockResolvedValue(config)
    template.mockResolvedValue({ name: "Aviso", bodyText: "Olá {{clientName}}" })
  })
  it("does nothing while disabled or without a template", async () => {
    settings.mockResolvedValueOnce({ ...config, enabled: false })
    await notify()
    template.mockResolvedValueOnce(null)
    await notify()
    expect(send).not.toHaveBeenCalled()
  })
  it("sends only to the alert number unless the client is enabled", async () => {
    await notify()
    expect(send).toHaveBeenCalledTimes(1)
    settings.mockResolvedValue({ ...config, sendToClient: true })
    await notify()
    expect(send).toHaveBeenCalledTimes(3)
  })
  it("logs a refused message and does not throw", async () => {
    send.mockRejectedValueOnce(new Error("recusado"))
    await expect(notify()).resolves.toBeUndefined()
    expect(log).toHaveBeenCalledWith({ data: expect.objectContaining({ status: "FAILED", error: "recusado" }) })
  })
})
