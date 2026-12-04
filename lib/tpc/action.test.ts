import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import type { TpcInput } from "@/lib/tpc/types"

// End to end against a fake local portal; permission, ApiLog and notifications are doubles.
const written = vi.hoisted(() => ({ logs: [] as unknown[], notifications: [] as unknown[] }))
vi.mock("@/lib/rbac", () => ({ requirePermission: async () => ({ organizationId: "org", userId: "user" }) }))
vi.mock("@/lib/integration-config", () => ({ getIntegrationConfig: async () => ({ timeoutMs: 5000 }) }))
vi.mock("@/lib/prisma", () => ({ prisma: { apiLog: { create: async (args: unknown) => written.logs.push(args) } } }))
vi.mock("@/services/notification.service", () => ({
  notificationService: { create: async (n: unknown) => written.notifications.push(n) },
}))

import { testTpcPayment } from "@/actions/integrations/tpc"

const requests: string[] = []
let paymentStatus = 200
let server: Server
let portalLink: string

beforeAll(async () => {
  server = createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://x").pathname
    requests.push(`${req.method} ${path}`)
    const isLogin = path.endsWith("/Login")
    res.writeHead(isLogin ? 200 : paymentStatus, { "Content-Type": "application/json" })
    res.end(
      JSON.stringify(
        isLogin
          ? { data: { LOGADOSUCESSO: true, TOKEN: "TOKEN-FALSO-123456", CODUSUARIOPS: "u1" } }
          : { data: { CPF: "52998224725", MerchantKey: "chave-do-gateway", IdBoleto: 777, PrecoProduto: 150.5 } }
      )
    )
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  portalLink = `http://127.0.0.1:${(server.address() as AddressInfo).port}/FrameHTML/`
})
afterAll(() => void server.close())
beforeEach(() => {
  requests.length = 0
  written.logs.length = 0
  written.notifications.length = 0
  paymentStatus = 200
})

const input = (): TpcInput => ({
  portalLink,
  login: "52998224725",
  senha: "senha-secreta",
  tipoIdentificacao: "0",
  codcoligada: "1",
  codfilial: "1",
  idps: "35",
  useSsl: true,
  consulta: "matricula",
  numeroInscricao: "10",
  idBoleto: "777",
  valorCentavos: "15050",
  parcelas: "1",
  buyer: {
    nomeImpresso: "Maria Teste",
    cpf: "52998224725",
    rg: "",
    email: "",
    telefone: "",
    cep: "",
    cidade: "",
    uf: "",
    bairro: "",
    rua: "",
    numero: "",
    pais: "",
  },
})

const SECRETS = ["senha-secreta", "TOKEN-FALSO", "52998224725", "chave-do-gateway"]

describe("testTpcPayment", () => {
  it("only logs in and reads, never calling the payment endpoint", async () => {
    const result = await testTpcPayment(input())
    expect(result.success).toBe(true)
    expect(requests).toEqual([
      "POST /FrameHTML/RM/API/TOTVSProcessoSeletivo/Login",
      "GET /FrameHTML/RM/API/TOTVSProcessoSeletivo/Financeiro/DadosPagCartaoMatric",
    ])
  })

  it("keeps password, token, CPF and gateway keys out of logs and of the browser", async () => {
    const result = await testTpcPayment(input())
    for (const text of [JSON.stringify(written), JSON.stringify(result)]) {
      for (const secret of SECRETS) expect(text).not.toContain(secret)
    }
  })

  it("explains a rejected query and notifies without personal data", async () => {
    paymentStatus = 401
    const result = await testTpcPayment(input())
    expect(result.success).toBe(false)
    expect(result.hint).toContain("cookies")
    expect(written.notifications).toHaveLength(1)
    for (const secret of SECRETS) expect(JSON.stringify(written)).not.toContain(secret)
  })

  it("calls nothing when the link points at cloud metadata", async () => {
    const result = await testTpcPayment({ ...input(), portalLink: "http://169.254.169.254/FrameHTML" })
    expect(result.step).toBe("input")
    expect(requests).toEqual([])
  })
})
