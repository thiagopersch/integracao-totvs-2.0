/**
 * HTTP client of /api/mobile/v1. Every failure becomes an ApiError with a message in Portuguese that
 * the screens can show as is: no connection, timeout, wrong server address, expired session,
 * validation errors per field (422) and the contract-limit confirmation (409).
 */

export type FieldErrors = Record<string, string[]>

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fieldErrors: FieldErrors = {},
    public extra: Record<string, unknown> = {}
  ) {
    super(message)
    this.name = "ApiError"
  }

  get isNetwork() {
    return this.code === "NETWORK" || this.code === "TIMEOUT"
  }
}

type ApiConfig = {
  baseUrl: string | null
  token: string | null
  /** The token was rejected: the app signs out. */
  onUnauthorized?: () => void
  /** The server requires a new password before anything else. */
  onPasswordChangeRequired?: () => void
}

const config: ApiConfig = { baseUrl: null, token: null }

export function configureApi(next: Partial<ApiConfig>) {
  Object.assign(config, next)
}

export function getApiBaseUrl() {
  return config.baseUrl
}

/** Address and headers of a file served by the API, for a native download. */
export function authorizedUrl(path: string, query?: Query) {
  if (!config.baseUrl) throw new ApiError(0, "NO_SERVER", "Configure o endereço do servidor.")
  const headers: Record<string, string> = config.token ? { Authorization: `Bearer ${config.token}` } : {}
  return { url: `${config.baseUrl}/api/mobile/v1${path}${buildQuery(query)}`, headers }
}

export type Query = Record<string, string | number | boolean | null | undefined>

export function buildQuery(query?: Query): string {
  if (!query) return ""
  const parts = Object.entries(query)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
  return parts.length ? `?${parts.join("&")}` : ""
}

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE"
  body?: unknown
  query?: Query
  /** false = no Authorization header and no sign-out on 401 (login). */
  auth?: boolean
  /** Overrides the configured server (login against a server not saved yet). */
  baseUrl?: string
  timeoutMs?: number
  signal?: AbortSignal
}

const DEFAULT_TIMEOUT_MS = 20_000

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, query, auth = true, timeoutMs = DEFAULT_TIMEOUT_MS } = options
  const baseUrl = options.baseUrl ?? config.baseUrl
  if (!baseUrl) throw new ApiError(0, "NO_SERVER", "Configure o endereço do servidor.")

  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  const onAbort = () => controller.abort()
  options.signal?.addEventListener("abort", onAbort)

  const headers: Record<string, string> = { Accept: "application/json" }
  if (body !== undefined) headers["Content-Type"] = "application/json"
  if (auth && config.token) headers.Authorization = `Bearer ${config.token}`

  let response: Response
  try {
    response = await fetch(`${baseUrl}/api/mobile/v1${path}${buildQuery(query)}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })
  } catch (error) {
    if (options.signal?.aborted) throw error
    if (timedOut) throw new ApiError(0, "TIMEOUT", "O servidor demorou para responder. Tente novamente.")
    throw new ApiError(0, "NETWORK", "Sem conexão com o servidor. Verifique sua internet e tente novamente.")
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener("abort", onAbort)
  }

  let payload: unknown = null
  const text = await response.text().catch(() => "")
  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      throw new ApiError(
        response.status,
        "BAD_RESPONSE",
        response.status === 404
          ? "Este servidor não tem a API do aplicativo. Confira o endereço (ou atualize o sistema web)."
          : "O servidor não respondeu como esperado. Confira o endereço e tente novamente."
      )
    }
  }

  if (response.ok) return payload as T

  const data = (payload ?? {}) as { error?: string; code?: string; errors?: FieldErrors } & Record<string, unknown>
  const code = data.code ?? `HTTP_${response.status}`
  const message = data.error ?? defaultMessage(response.status)
  const { error: _e, code: _c, errors, ...extra } = data

  if (response.status === 401 && auth) config.onUnauthorized?.()
  if (response.status === 403 && code === "PASSWORD_CHANGE_REQUIRED") config.onPasswordChangeRequired?.()

  throw new ApiError(response.status, code, message, errors ?? {}, extra)
}

function defaultMessage(status: number) {
  if (status === 401) return "Sessão expirada. Entre novamente."
  if (status === 403) return "Você não tem permissão para esta ação."
  if (status === 404) return "Registro não encontrado."
  if (status === 429) return "Muitas requisições. Aguarde um instante."
  if (status >= 500) return "Erro inesperado no servidor. Tente novamente."
  return "Não foi possível concluir a operação."
}

/** Message to show for any error thrown by a request (or anything else). */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error && error.message) return error.message
  return "Algo deu errado. Tente novamente."
}

/** First message of a field from a 422 response. */
export function fieldError(error: unknown, field: string): string | undefined {
  return error instanceof ApiError ? error.fieldErrors[field]?.[0] : undefined
}
