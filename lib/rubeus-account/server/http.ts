import axios from "axios"
import type { CookieJar } from "@/lib/rubeus-account/server/cookie-jar"
import { RubeusAccountError } from "@/lib/rubeus-account/server/errors"
import { withSpan } from "@/lib/tracing"

/**
 * HTTP layer of the Rubeus login chain: only Rubeus hosts over HTTPS, redirects followed by hand
 * (so every hop is checked and its cookies stored), no retries and no memo. axios rather than
 * `fetch` on purpose: the traced `fetch` would export URLs that carry one-time tokens.
 */

export const LOGIN_ORIGIN = "https://login.rubeus.com.br"
/** "Integração TOTVS", the CRM app that holds the integration logs. */
export const INTEGRATOR_ORIGIN = "https://apptotvscrm.rubeus.com.br"
const MAX_REDIRECTS = 5

export function isAllowedRubeusUrl(url: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  if (parsed.protocol !== "https:" || parsed.port || parsed.username || parsed.password) return false
  const host = parsed.hostname
  // Anything under Rubeus' own domains (e.g. crmunasp.rubeus.com.br). Never "contains rubeus":
  // anyone can register such a name, and tokens and sessions are sent to these hosts.
  return host === "admin.portal.apprbs.com.br" || /^([a-z0-9-]+\.)*(apprubeus|rubeus)\.com\.br$/.test(host)
}

export interface HttpRequest {
  method: "GET" | "POST"
  url: string
  headers: Record<string, string>
  body?: string
  timeoutMs: number
  signal?: AbortSignal
}

export interface HttpResponse {
  status: number
  headers: { location?: string; "set-cookie"?: string[] }
  data: unknown
}

/** Sends ONE request, without following redirects. Injectable so tests never reach Rubeus. */
export type Send = (request: HttpRequest) => Promise<HttpResponse>

export const axiosSend: Send = async ({ method, url, headers, body, timeoutMs, signal }) => {
  const res = await axios.request({
    method,
    url,
    headers,
    data: body,
    timeout: timeoutMs,
    signal,
    maxRedirects: 0,
    validateStatus: () => true,
  })
  return { status: res.status, headers: res.headers as HttpResponse["headers"], data: res.data }
}

export interface RubeusRequest {
  method: "GET" | "POST"
  url: string
  headers?: Record<string, string>
  /** Sent as JSON. */
  json?: unknown
  /** Sent as `application/x-www-form-urlencoded` (the CRM's own endpoints). Ignored when `json` is set. */
  form?: string
}

export interface RubeusHttp {
  jar: CookieJar
  /** `step` names the stage in errors and traces — never the URL. */
  request(step: string, request: RubeusRequest): Promise<{ status: number; data: unknown; url: string }>
}

export function createRubeusHttp(
  jar: CookieJar,
  options: { timeoutMs: number; send?: Send; signal?: AbortSignal }
): RubeusHttp {
  const send = options.send ?? axiosSend

  return {
    jar,
    async request(step, { method, url, headers = {}, json, form }) {
      const contentType =
        json === undefined && form !== undefined ? "application/x-www-form-urlencoded" : "application/json"
      let current = { method, url, body: json === undefined ? form : JSON.stringify(json) }
      for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        if (!isAllowedRubeusUrl(current.url)) {
          throw new RubeusAccountError("upstream", `A Rubeus indicou um endereço não permitido (${step})`, { step })
        }
        const cookie = jar.header(current.url)
        const res = await withSpan(
          `rubeus-account ${step}`,
          { integration: "RUBEUS", "http.method": current.method },
          async () => {
            try {
              return await send({
                method: current.method,
                url: current.url,
                body: current.body,
                headers: {
                  Accept: "application/json, text/plain, */*",
                  ...(current.body === undefined ? {} : { "Content-Type": contentType }),
                  ...headers,
                  ...(cookie ? { Cookie: cookie } : {}),
                },
                timeoutMs: options.timeoutMs,
                signal: options.signal,
              })
            } catch (error) {
              // Rethrown stripped: the axios error carries the request body, headers and URL.
              const networkCode = (error as { code?: string }).code
              throw new RubeusAccountError("upstream", `Falha de comunicação com a Rubeus (${step})`, {
                step,
                networkCode,
              })
            }
          }
        )
        jar.absorb(current.url, res.headers["set-cookie"])

        const location = res.status >= 300 && res.status < 400 ? res.headers.location : undefined
        if (!location) return { status: res.status, data: res.data, url: current.url }

        // 307/308 repeat the request; the others continue as a GET without body.
        const keep = res.status === 307 || res.status === 308
        current = {
          method: keep ? current.method : "GET",
          url: new URL(location, current.url).toString(),
          body: keep ? current.body : undefined,
        }
      }
      throw new RubeusAccountError("upstream", `A Rubeus redirecionou vezes demais (${step})`, { step })
    },
  }
}
