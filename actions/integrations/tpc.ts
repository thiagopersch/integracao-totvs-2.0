"use server"

import https from "node:https"
import axios from "axios"
import type { Prisma } from "@/generated/prisma/client"
import { classifyError } from "@/lib/error-kind"
import { getIntegrationConfig } from "@/lib/integration-config"
import { buildIntegrationTestFailedNotification } from "@/lib/notification-types"
import { prisma } from "@/lib/prisma"
import { requirePermission } from "@/lib/rbac"
import { buildPaymentPreview, keyPaths, maskCpfsInText, maskLogin, sanitize } from "@/lib/tpc/response"
import type { TpcConsulta, TpcInput, TpcResult } from "@/lib/tpc/types"
import { sortFindings, validateForm, validatePaymentData } from "@/lib/tpc/validation"
import { isMetadataHost } from "@/lib/url-safety"
import { notificationService } from "@/services/notification.service"

const API_PATH = "/RM/API/TOTVSProcessoSeletivo"

/** Read-only queries. The payment and anti-fraud endpoints are deliberately absent. */
const CONSULTA_PATHS: Record<TpcConsulta, string> = {
  inscricao: "/Financeiro/DadosPagCartao",
  matricula: "/Financeiro/DadosPagCartaoMatric",
  matriculaBoleto: "/Financeiro/DadosPagCartaoMatricIdBoleto",
}

const IIS_HINT =
  "No Portal do Aluno o TPC depende de ARR e URL Rewrite no IIS e das chaves ApiPort e DefaultDB no RM.Host.Service.exe.config (porta padrão da API: 8051)."

function parseMaybeJson(data: unknown): unknown {
  if (typeof data !== "string") return data
  try {
    return JSON.parse(data)
  } catch {
    return data
  }
}

function baseUrl(portalLink: string): string | null {
  try {
    const url = new URL(portalLink.trim())
    if (url.protocol !== "https:" && url.protocol !== "http:") return null
    if (url.username || url.password || url.search || url.hash || isMetadataHost(url.hostname)) return null
    return `${url.origin}${url.pathname.replace(/\/+$/, "")}${API_PATH}`
  } catch {
    return null
  }
}

/** Logs in to the Processo Seletivo portal and reads the card payment data. Never pays. */
export async function testTpcPayment(input: TpcInput): Promise<TpcResult> {
  const { organizationId, userId } = await requirePermission("tpi", "execute")

  const path = CONSULTA_PATHS[input.consulta]
  const base = baseUrl(input.portalLink)
  const formFindings = validateForm(input)
  const stop = (error: string): TpcResult => ({
    step: "input",
    success: false,
    error,
    findings: sortFindings(formFindings),
  })

  if (!base) return stop("Link do portal inválido. Use o endereço completo, como https://dominio/FrameHTML.")
  if (!path) return stop("Tipo de consulta inválido.")
  if (
    !input.login ||
    !input.senha ||
    !input.codcoligada ||
    !input.codfilial ||
    !input.idps ||
    !input.numeroInscricao.trim()
  ) {
    return stop("Preencha login, senha, coligada, filial, IDPS e número da inscrição.")
  }
  if (input.consulta === "matriculaBoleto" && !input.idBoleto.trim()) return stop("Informe o ID do boleto.")

  const httpsAgent = new https.Agent({ rejectUnauthorized: input.useSsl })
  const timeout = (await getIntegrationConfig(organizationId, "TPI")).timeoutMs
  // The password travels in the query string: following a redirect could hand it to another host.
  const common = { httpsAgent, timeout, maxRedirects: 0, validateStatus: () => true }
  const userAgent = { "User-Agent": "integracao-totvs/1.0" }
  const requestSummary = {
    login: maskLogin(input.login),
    tipoIdentificacao: input.tipoIdentificacao,
    codcoligada: input.codcoligada,
    codfilial: input.codfilial,
    idps: input.idps,
  }

  const log = (data: Omit<Prisma.ApiLogUncheckedCreateInput, "organizationId" | "userId" | "integration">) =>
    prisma.apiLog.create({ data: { organizationId, userId, integration: "TPC", ...data } })
  /** Only the HTTP status or the connection error: API messages may carry personal data. */
  const notify = async (errorMessage: string, errorKind: ReturnType<typeof classifyError>, url: string) => {
    const notification = buildIntegrationTestFailedNotification({ integration: "TPC", errorMessage, errorKind, url })
    await notificationService.create({ organizationId, userId, ...notification })
  }

  // ── 1. Login ──────────────────────────────────────────────────────────────
  const loginUrl = `${base}/Login`
  let loginStatus: number
  let loginBody: unknown
  let setCookies: string[]
  const loginStart = Date.now()
  try {
    const res = await axios.post(loginUrl, null, {
      ...common,
      headers: userAgent,
      params: {
        login: input.login,
        senha: input.senha,
        tipoIdentificacao: input.tipoIdentificacao,
        codcoligada: input.codcoligada,
        codfilial: input.codfilial,
        idps: input.idps,
      },
    })
    loginStatus = res.status
    loginBody = parseMaybeJson(res.data)
    setCookies = (res.headers["set-cookie"] ?? []).map((c) => c.split(";")[0].trim()).filter(Boolean)
  } catch (error) {
    const errorMessage = (error as Error).message
    await log({
      url: loginUrl,
      httpMethod: "POST",
      duration: Date.now() - loginStart,
      error: errorMessage,
      requestSummary,
    })
    await notify(errorMessage, classifyError(error), loginUrl)
    return { step: "login", success: false, error: errorMessage, hint: IIS_HINT, findings: sortFindings(formFindings) }
  }

  const inner = (loginBody as { data?: { TOKEN?: string; LOGADOSUCESSO?: boolean; CODUSUARIOPS?: string } } | null)
    ?.data
  const loginHttpFailed = loginStatus >= 300
  const token = !loginHttpFailed && inner?.LOGADOSUCESSO === true ? inner.TOKEN : undefined
  const loginIsObject = !!loginBody && typeof loginBody === "object"
  const loginView = loginIsObject ? sanitize(loginBody) : "A resposta não é JSON."

  await log({
    url: loginUrl,
    httpMethod: "POST",
    httpStatus: loginStatus,
    duration: Date.now() - loginStart,
    error: loginHttpFailed ? `HTTP ${loginStatus}` : undefined,
    requestSummary,
    responseSummary: { logadoSucesso: !!token, campos: loginIsObject ? keyPaths(loginBody) : [] },
  })

  if (!token) {
    if (loginHttpFailed) await notify(`HTTP ${loginStatus}`, loginStatus === 401 ? "auth" : "http", loginUrl)
    return {
      step: "login",
      success: false,
      error: loginHttpFailed ? `HTTP ${loginStatus} no login` : "A API respondeu, mas o login não teve sucesso",
      hint: loginStatus === 404 || loginStatus >= 500 || !loginIsObject ? IIS_HINT : undefined,
      loginStatus,
      loginView,
      findings: sortFindings(formFindings),
    }
  }

  // ── 2. Payment data (GET only) ────────────────────────────────────────────
  const consultaUrl = `${base}${path}`
  const cookies = [".ASPXAUTH=", `EduPSAutenticacaoToken=${token}`]
  for (const cookie of setCookies) {
    const name = cookie.split("=")[0]
    if (name !== ".ASPXAUTH" && name !== "EduPSAutenticacaoToken") cookies.push(cookie)
  }
  const params: Record<string, string> = { numeroInscricao: input.numeroInscricao.trim() }
  if (input.consulta === "matriculaBoleto") params.idBoleto = input.idBoleto.trim()

  const preview = buildPaymentPreview(input, inner?.CODUSUARIOPS)
  const done = { step: "consulta" as const, loginStatus, loginView, preview }
  const start = Date.now()

  try {
    const res = await axios.get(consultaUrl, {
      ...common,
      params,
      headers: { ...userAgent, Cookie: cookies.join("; ") },
    })
    const body = parseMaybeJson(res.data)
    const isObject = !!body && typeof body === "object"
    const failed = res.status >= 300 || !isObject

    await log({
      url: consultaUrl,
      httpMethod: "GET",
      httpStatus: res.status,
      duration: Date.now() - start,
      error: res.status >= 300 ? `HTTP ${res.status}` : !isObject ? "Resposta não é JSON" : undefined,
      requestSummary: { ...requestSummary, ...params },
      responseSummary: { campos: isObject ? keyPaths(body) : [] },
    })

    if (failed) {
      const errorMessage = res.status >= 300 ? `HTTP ${res.status}` : "Resposta não é JSON"
      await notify(errorMessage, res.status === 401 ? "auth" : "http", consultaUrl)
      const apiMessage = isObject
        ? ((body as Record<string, unknown>).Message ?? (body as Record<string, unknown>).Mensagem)
        : undefined
      return {
        ...done,
        success: false,
        error:
          typeof apiMessage === "string" && apiMessage
            ? `${errorMessage}: ${maskCpfsInText(apiMessage)}`
            : errorMessage,
        hint:
          res.status === 401 || res.status === 403
            ? "O login funcionou: os cookies usados no TPI podem não valer para o cartão nesta versão do portal."
            : undefined,
        consultaStatus: res.status,
        consultaView: isObject ? sanitize(body) : undefined,
        findings: sortFindings(formFindings),
      }
    }

    return {
      ...done,
      success: true,
      consultaStatus: res.status,
      consultaView: sanitize(body),
      findings: sortFindings([...validatePaymentData(input, body), ...formFindings]),
    }
  } catch (error) {
    const errorMessage = (error as Error).message
    await log({
      url: consultaUrl,
      httpMethod: "GET",
      duration: Date.now() - start,
      error: errorMessage,
      requestSummary: { ...requestSummary, ...params },
    })
    await notify(errorMessage, classifyError(error), consultaUrl)
    return { ...done, success: false, error: errorMessage, findings: sortFindings(formFindings) }
  }
}
