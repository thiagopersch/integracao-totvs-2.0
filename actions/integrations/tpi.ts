"use server";

import { getIntegrationConfig } from "@/lib/integration-config";
import https from "node:https";
import axios from "axios";
import { requirePermission } from "@/lib/rbac";
import { notificationService } from "@/services/notification.service";
import { buildIntegrationTestFailedNotification } from "@/lib/notification-types";
import { classifyError } from "@/lib/error-kind";
import { prisma } from "@/lib/prisma";
import { keyPaths, maskCpfsInText, maskLogin, sanitize } from "@/lib/tpc/response";
import type { Prisma } from "@/generated/prisma/client";

/** Fixed relative to the customer's own "portal do aluno" link — only the base link is per-client. */
const TPI_LOGIN_PATH = "/RM/API/TOTVSProcessoSeletivo/Login";

export interface TpiLoginInput {
  portalLink: string;
  login: string;
  senha: string;
  tipoIdentificacao: string;
  codcoligada: string;
  codfilial: string;
  idps: string;
  useSsl: boolean;
}

function parseMaybeJson(data: unknown): unknown {
  if (typeof data !== "string") return data;
  try {
    return JSON.parse(data);
  } catch {
    return data;
  }
}

/** ApiLog never receives values from the portal (they carry TOKEN and personal data): only key paths and outcome codes. */
function toLogSummary(data: unknown): Prisma.InputJsonValue {
  if (!data || typeof data !== "object") return { nonJson: true, length: String(data ?? "").length };
  const root = data as { data?: { LOGADOSUCESSO?: unknown }; CodReturno?: unknown };
  const summary: Record<string, string[] | boolean | number> = { keys: keyPaths(data) };
  if (typeof root.data?.LOGADOSUCESSO === "boolean") summary.LOGADOSUCESSO = root.data.LOGADOSUCESSO;
  if (typeof root.CodReturno === "number") summary.CodReturno = root.CodReturno;
  return summary;
}

function toRequestSummary(input: TpiLoginInput) {
  return {
    login: maskLogin(input.login),
    tipoIdentificacao: input.tipoIdentificacao,
    codcoligada: input.codcoligada,
    codfilial: input.codfilial,
    idps: input.idps,
  };
}

/** What goes to the browser: session tokens removed at any depth, other secrets and CPFs masked. */
function toClientData(data: unknown): unknown {
  // A non-JSON body can't be inspected key by key and may echo the token or the password.
  if (typeof data === "string") return data ? `[resposta não-JSON omitida: ${data.length} caracteres]` : data;
  const withoutToken: unknown = JSON.parse(JSON.stringify(data ?? null, (key, value) => (/token/i.test(key) ? undefined : value)));
  return sanitize(withoutToken);
}

/** Payment codes go through untouched: CPF masking would corrupt the QR image and the copia-e-cola. */
function toClientPix(data: unknown): TpiPixData {
  const safe = toClientData(data);
  if (!safe || typeof safe !== "object" || !data || typeof data !== "object") return safe as TpiPixData;
  const result = { ...(safe as TpiPixData) };
  for (const key of ["QrCode", "QrCodeTexto", "Link"] as const) {
    const original = (data as TpiPixData)[key];
    if (typeof original === "string") result[key] = original;
  }
  return result;
}

export async function testTpiLogin(input: TpiLoginInput) {
  const { organizationId, userId } = await requirePermission("tpi", "execute");

  const base = input.portalLink.trim().replace(/\/+$/, "");
  if (!base) return { success: false, error: "Informe o link do portal do aluno" };

  const url = `${base}${TPI_LOGIN_PATH}`;
  // Never persist the password, and the login (usually a CPF) only masked.
  const requestSummary = toRequestSummary(input);
  const startTime = Date.now();

  try {
    const res = await axios.post(url, null, {
      params: {
        login: input.login,
        senha: input.senha,
        tipoIdentificacao: input.tipoIdentificacao,
        codcoligada: input.codcoligada,
        codfilial: input.codfilial,
        idps: input.idps,
      },
      httpsAgent: new https.Agent({ rejectUnauthorized: input.useSsl }),
      headers: { "User-Agent": "integracao-totvs/1.0" },
      validateStatus: () => true,
      timeout: (await getIntegrationConfig(organizationId, "TPI")).timeoutMs,
    });
    const duration = Date.now() - startTime;
    const failed = res.status >= 400;

    await prisma.apiLog.create({
      data: {
        organizationId,
        userId,
        integration: "TPI",
        url,
        httpMethod: "POST",
        httpStatus: res.status,
        duration,
        error: failed ? `HTTP ${res.status}` : undefined,
        requestSummary,
        responseSummary: toLogSummary(parseMaybeJson(res.data)),
      },
    });

    if (failed) {
      const notification = buildIntegrationTestFailedNotification({
        integration: "TPI",
        errorMessage: `HTTP ${res.status}`,
        errorKind: res.status === 401 ? "auth" : "http",
        url,
      });
      await notificationService.create({ organizationId, userId, ...notification });
    }

    const data = toClientData(parseMaybeJson(res.data)) as TpiPixResult["login"]["data"];
    return { success: true, url, httpStatus: res.status, data };
  } catch (error) {
    const duration = Date.now() - startTime;
    const errorMessage = (error as Error).message;

    await prisma.apiLog.create({
      data: { organizationId, userId, integration: "TPI", url, httpMethod: "POST", duration, error: errorMessage, requestSummary },
    });

    const notification = buildIntegrationTestFailedNotification({ integration: "TPI", errorMessage, errorKind: classifyError(error), url });
    await notificationService.create({ organizationId, userId, ...notification });

    return { success: false, url, error: errorMessage };
  }
}

const TPI_PIX_PATH = "/RM/API/TOTVSProcessoSeletivo/Financeiro/v1/DadosPagamentoPix";

export interface TpiPixInput extends TpiLoginInput {
  idBoleto: string;
  valor: string;
}

export interface TpiPixBoletoLan {
  CodColigada?: number;
  IdBoleto?: number;
  IdLan?: number | null;
  ValorPago?: number;
}

export interface TpiPixData {
  CodColigada?: number;
  CodFilial?: number;
  BoletosLan?: TpiPixBoletoLan[];
  Valor?: number;
  IdCarteira?: string | null;
  IdTrasancao?: number | null;
  QrCode?: string | null;
  QrCodeTexto?: string | null;
  Link?: string | null;
  DataExpiracao?: string | null;
  DataOperacao?: string | null;
  DataPagamento?: string | null;
  Status?: string | number | null;
  NSU?: string | null;
  IdProcesso?: string | number | null;
  CodReturno?: number | null;
  Mensagem?: string | null;
  ValidaCNABPix?: boolean | null;
  CanalPagamento?: number | null;
  StatusTransacao?: string | number | null;
  InternalId?: string | null;
  [key: string]: unknown;
}

interface TpiStepResult<T = unknown> {
  url: string;
  httpStatus?: number;
  data?: T;
  error?: string;
}

export interface TpiPixResult {
  success: boolean;
  step: "login" | "pix";
  error?: string;
  login: TpiStepResult<{ data?: { CODUSUARIOPS?: string; NOME?: string; LOGADOSUCESSO?: boolean }; messages?: unknown[] }>;
  pix?: TpiStepResult<TpiPixData>;
}

/** Logs in (same request as testTpiLogin) and, with the returned TOKEN as the auth cookie, fetches the PIX payment data of a boleto. */
export async function testTpiPix(input: TpiPixInput): Promise<TpiPixResult> {
  const { organizationId, userId } = await requirePermission("tpi", "execute");

  const base = input.portalLink.trim().replace(/\/+$/, "");
  const loginUrl = `${base}${TPI_LOGIN_PATH}`;
  const pixUrl = `${base}${TPI_PIX_PATH}`;
  if (!base) return { success: false, step: "login", error: "Informe o link do portal do aluno", login: { url: loginUrl } };
  if (!input.idBoleto.trim() || !input.valor.trim()) {
    return { success: false, step: "pix", error: "Informe o ID do boleto e o valor", login: { url: loginUrl } };
  }

  const httpsAgent = new https.Agent({ rejectUnauthorized: input.useSsl });
  const timeout = (await getIntegrationConfig(organizationId, "TPI")).timeoutMs;

  // ── 1. Login ──────────────────────────────────────────────────────────────
  let loginResult: TpiPixResult["login"];
  let cookies: string[] = [];
  let token = ""; // stays on the server
  const loginStart = Date.now();
  try {
    const res = await axios.post(loginUrl, null, {
      params: {
        login: input.login,
        senha: input.senha,
        tipoIdentificacao: input.tipoIdentificacao,
        codcoligada: input.codcoligada,
        codfilial: input.codfilial,
        idps: input.idps,
      },
      httpsAgent,
      headers: { "User-Agent": "integracao-totvs/1.0" },
      validateStatus: () => true,
      timeout,
    });
    const data = parseMaybeJson(res.data) as { data?: { TOKEN?: string; LOGADOSUCESSO?: boolean } } | undefined;
    const failed = res.status >= 400;
    const inner = data && typeof data === "object" && data.data && typeof data.data === "object" ? data.data : undefined;

    await prisma.apiLog.create({
      data: {
        organizationId,
        userId,
        integration: "TPI",
        url: loginUrl,
        httpMethod: "POST",
        httpStatus: res.status,
        duration: Date.now() - loginStart,
        error: failed ? `HTTP ${res.status}` : undefined,
        requestSummary: toRequestSummary(input),
        responseSummary: toLogSummary(data),
      },
    });

    loginResult = { url: loginUrl, httpStatus: res.status, data: toClientData(data) as TpiPixResult["login"]["data"] };
    cookies = (res.headers["set-cookie"] ?? []).map((c) => c.split(";")[0].trim()).filter(Boolean);

    if (failed || inner?.LOGADOSUCESSO !== true || !inner?.TOKEN) {
      const errorMessage = failed ? `HTTP ${res.status}` : "Login não teve sucesso";
      if (failed) {
        const notification = buildIntegrationTestFailedNotification({
          integration: "TPI",
          errorMessage,
          errorKind: res.status === 401 ? "auth" : "http",
          url: loginUrl,
        });
        await notificationService.create({ organizationId, userId, ...notification });
      }
      return { success: false, step: "login", error: errorMessage, login: loginResult };
    }
    token = inner.TOKEN;
  } catch (error) {
    const errorMessage = (error as Error).message;
    await prisma.apiLog.create({
      data: { organizationId, userId, integration: "TPI", url: loginUrl, httpMethod: "POST", duration: Date.now() - loginStart, error: errorMessage, requestSummary: toRequestSummary(input) },
    });
    const notification = buildIntegrationTestFailedNotification({ integration: "TPI", errorMessage, errorKind: classifyError(error), url: loginUrl });
    await notificationService.create({ organizationId, userId, ...notification });
    return { success: false, step: "login", error: errorMessage, login: { url: loginUrl, error: errorMessage } };
  }

  // ── 2. PIX ────────────────────────────────────────────────────────────────
  const cookieParts = [".ASPXAUTH=", `EduPSAutenticacaoToken=${token}`];
  for (const c of cookies) {
    const name = c.split("=")[0];
    if (name !== ".ASPXAUTH" && name !== "EduPSAutenticacaoToken") cookieParts.push(c);
  }
  const valor = input.valor.trim().replace(",", ".");
  const pixParams = { codcoligada: input.codcoligada, codfilial: input.codfilial, idBoleto: input.idBoleto.trim(), valor };
  const pixStart = Date.now();

  try {
    const res = await axios.get(pixUrl, {
      params: pixParams,
      httpsAgent,
      headers: { "User-Agent": "integracao-totvs/1.0", Cookie: cookieParts.join("; ") },
      validateStatus: () => true,
      timeout,
    });
    const data = parseMaybeJson(res.data) as TpiPixData;
    const failed = res.status >= 400;

    await prisma.apiLog.create({
      data: {
        organizationId,
        userId,
        integration: "TPI",
        url: pixUrl,
        httpMethod: "GET",
        httpStatus: res.status,
        duration: Date.now() - pixStart,
        error: failed ? `HTTP ${res.status}` : undefined,
        requestSummary: pixParams,
        responseSummary: toLogSummary(data),
      },
    });

    if (failed) {
      const apiMessage = data && typeof data === "object" ? (data.Message ?? data.Mensagem) : undefined;
      // The API text may carry personal data: it is shown on screen but never persisted.
      const pixError = typeof apiMessage === "string" && apiMessage ? `HTTP ${res.status}: ${maskCpfsInText(apiMessage)}` : `HTTP ${res.status}`;
      const notification = buildIntegrationTestFailedNotification({
        integration: "TPI",
        errorMessage: `HTTP ${res.status}`,
        errorKind: res.status === 401 ? "auth" : "http",
        url: pixUrl,
      });
      await notificationService.create({ organizationId, userId, ...notification });
      return { success: false, step: "pix", error: pixError, login: loginResult, pix: { url: pixUrl, httpStatus: res.status, data: toClientPix(data) } };
    }

    return { success: true, step: "pix", login: loginResult, pix: { url: pixUrl, httpStatus: res.status, data: toClientPix(data) } };
  } catch (error) {
    const errorMessage = (error as Error).message;
    await prisma.apiLog.create({
      data: { organizationId, userId, integration: "TPI", url: pixUrl, httpMethod: "GET", duration: Date.now() - pixStart, error: errorMessage, requestSummary: pixParams },
    });
    const notification = buildIntegrationTestFailedNotification({ integration: "TPI", errorMessage, errorKind: classifyError(error), url: pixUrl });
    await notificationService.create({ organizationId, userId, ...notification });
    return { success: false, step: "pix", error: errorMessage, login: loginResult, pix: { url: pixUrl, error: errorMessage } };
  }
}
