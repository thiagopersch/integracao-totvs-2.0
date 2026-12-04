import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

// End to end against a fake local portal; permission, ApiLog and notifications are doubles.
const written = vi.hoisted(() => ({ logs: [] as unknown[], notifications: [] as unknown[] }))
vi.mock("@/lib/rbac", () => ({ requirePermission: async () => ({ organizationId: "org", userId: "user" }) }))
vi.mock("@/lib/integration-config", () => ({ getIntegrationConfig: async () => ({ timeoutMs: 5000 }) }))
vi.mock("@/lib/prisma", () => ({ prisma: { apiLog: { create: async (args: unknown) => written.logs.push(args) } } }))
vi.mock("@/services/notification.service", () => ({
  notificationService: { create: async (n: unknown) => written.notifications.push(n) },
}))

import { testTpiLogin, testTpiPix } from "@/actions/integrations/tpi"

const CPF = "52998224725"
const QR_TEXT = `000201.${CPF}.6304ABCD`
const loginBody = (ok: boolean) =>
  JSON.stringify({
    data: { LOGADOSUCESSO: ok, TOKEN: "TOKEN-FALSO-123456", NOME: "Maria Teste", CPF, CODUSUARIOPS: "u1" },
    messages: [{ detail: `CPF ${CPF}` }],
  })

let loginReply = { status: 200, body: loginBody(true) }
let pixStatus = 200
const cookies: string[] = []
let server: Server
let portalLink: string

beforeAll(async () => {
  server = createServer((req, res) => {
    const isLogin = new URL(req.url ?? "/", "http://x").pathname.endsWith("/Login")
    if (!isLogin) cookies.push(req.headers.cookie ?? "")
    res.writeHead(isLogin ? loginReply.status : pixStatus, { "Content-Type": "application/json" })
    res.end(
      isLogin
        ? loginReply.body
        : JSON.stringify({ CodReturno: 1, CPF, NomePagador: "Maria Teste", QrCodeTexto: QR_TEXT, Message: `Falha para ${CPF}` })
    )
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  portalLink = `http://127.0.0.1:${(server.address() as AddressInfo).port}/FrameHTML/`
})
afterAll(() => void server.close())
beforeEach(() => {
  loginReply = { status: 200, body: loginBody(true) }
  pixStatus = 200
  cookies.length = 0
  written.logs.length = 0
  written.notifications.length = 0
})

const input = () => ({
  portalLink,
  login: CPF,
  senha: "senha-secreta",
  tipoIdentificacao: "0",
  codcoligada: "1",
  codfilial: "1",
  idps: "35",
  useSsl: true,
  idBoleto: "777",
  valor: "150.5",
})

const PRIVATE = ["senha-secreta", "TOKEN-FALSO", CPF, "Maria Teste"]
const expectNothingPrivateStored = () => {
  const stored = JSON.stringify(written)
  for (const value of PRIVATE) expect(stored).not.toContain(value)
}

describe("testTpiLogin", () => {
  it("logs a masked login and no response values", async () => {
    await testTpiLogin(input())
    expect(written.logs).toHaveLength(1)
    expect(JSON.stringify(written.logs)).toContain("***.982.247-**")
    expectNothingPrivateStored()
  })

  it("returns no TOKEN nor full CPF", async () => {
    const result = await testTpiLogin(input())
    expect(result.data?.data?.LOGADOSUCESSO).toBe(true)
    const returned = JSON.stringify(result)
    expect(returned).not.toContain("TOKEN")
    expect(returned).not.toContain(CPF)
  })

  it("omits a non-JSON body, which may echo secrets", async () => {
    loginReply = { status: 500, body: `<error>TOKEN-FALSO senha-secreta ${CPF}</error>` }
    const result = await testTpiLogin(input())
    for (const value of PRIVATE) expect(JSON.stringify(result)).not.toContain(value)
    expectNothingPrivateStored()
  })
})

describe("testTpiPix", () => {
  it("uses the TOKEN on the server only and keeps the PIX code intact", async () => {
    const result = await testTpiPix(input())
    expect(result.success).toBe(true)
    expect(cookies[0]).toContain("EduPSAutenticacaoToken=TOKEN-FALSO-123456")
    expect(JSON.stringify(result)).not.toContain("TOKEN-FALSO")
    expect(result.pix?.data?.QrCodeTexto).toBe(QR_TEXT)
    expect(result.pix?.data?.CPF).not.toBe(CPF)
    expect(written.logs).toHaveLength(2)
    expectNothingPrivateStored()
  })

  it("returns no TOKEN when the login does not succeed", async () => {
    loginReply = { status: 200, body: loginBody(false) }
    const result = await testTpiPix(input())
    expect(result.step).toBe("login")
    expect(JSON.stringify(result)).not.toContain("TOKEN-FALSO")
    expectNothingPrivateStored()
  })

  it("masks the API error on screen and does not persist it", async () => {
    pixStatus = 500
    const result = await testTpiPix(input())
    expect(result.error).toBe("HTTP 500: Falha para ***.982.247-**")
    expect(written.notifications).toHaveLength(1)
    expect(JSON.stringify(written)).not.toContain("Falha para")
    expectNothingPrivateStored()
  })
})
