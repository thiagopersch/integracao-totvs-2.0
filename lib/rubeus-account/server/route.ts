import { getIntegrationConfig } from "@/lib/integration-config"
import { logApiCall, logAndNotifyFailure } from "@/lib/ps-docs/api-helpers"
import { requireAnyPermission } from "@/lib/rbac"
import { CookieJar, type StoredCookie } from "@/lib/rubeus-account/server/cookie-jar"
import { RubeusAccountError } from "@/lib/rubeus-account/server/errors"
import { createRubeusHttp, LOGIN_ORIGIN } from "@/lib/rubeus-account/server/http"
import type { RubeusAccountErrorCode, RubeusAccountFailure } from "@/lib/rubeus-account/types"
import { RUBEUS_TOOLS } from "@/lib/rubeus-history/tools"
import type { RequestContext } from "@/lib/tenant"

/** Plumbing shared by the two `/api/rubeus-session` handlers. */

/** "SQL docs" never calls Rubeus, so it doesn't grant access to the Rubeus account login. */
const GRANTS = RUBEUS_TOOLS.filter((t) => t.tool !== "SQL_DOCS").map((t): [string, string] => [t.resource, "execute"])

const NO_STORE = { "Cache-Control": "no-store" }

const STATUS: Record<RubeusAccountErrorCode, number> = {
  invalid_input: 400,
  credentials: 422,
  two_factor: 422,
  expired: 422,
  forbidden: 403,
  rate_limited: 429,
  upstream: 502,
}

export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: NO_STORE })

export const failure = (code: RubeusAccountErrorCode, error: string) => json({ code, error } satisfies RubeusAccountFailure, STATUS[code])

export async function authorizeRubeus(): Promise<RequestContext | null> {
  try {
    return await requireAnyPermission(GRANTS)
  } catch {
    return null
  }
}

export const unauthorized = () => failure("forbidden", "Sem permissão para as ferramentas Rubeus")

export async function rubeusHttpFor(organizationId: string, cookies: StoredCookie[] = [], minTimeoutMs = 0, signal?: AbortSignal) {
  const { timeoutMs } = await getIntegrationConfig(organizationId, "RUBEUS")
  return createRubeusHttp(new CookieJar(cookies), { timeoutMs: Math.max(timeoutMs, minTimeoutMs), signal })
}

/** Only the account cookies go back into the ticket — CRM and portal cookies are dropped. */
export const accountCookies = (jar: CookieJar) => jar.forUrl(LOGIN_ORIGIN)

// Logs carry the step, the HTTP status and the client — never e-mail, password, cookies or tokens.
const LOG_URL = "rubeus-account"

export function logSuccess(ctx: RequestContext, step: string, summary: Record<string, string | number>) {
  return logApiCall({
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    integration: "RUBEUS",
    url: `${LOG_URL}/${step}`,
    httpMethod: "POST",
    httpStatus: 200,
    responseSummary: summary,
  })
}

/** Turns any error into the response. Only failures that aren't the user's doing are logged. */
export async function handleFailure(ctx: RequestContext, step: string, error: unknown, clientId?: string) {
  if (error instanceof RubeusAccountError && error.kind !== "upstream") return failure(error.kind, error.message)
  // Anything unexpected keeps its message out of the logs: it could quote request data.
  const safe = error instanceof RubeusAccountError ? error : new RubeusAccountError("upstream", `Falha inesperada na integração Rubeus (${step})`, { step })
  await logAndNotifyFailure({
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    integration: "RUBEUS",
    url: `${LOG_URL}/${safe.details.step ?? step}`,
    method: "POST",
    idPs: clientId ?? "-",
    error: safe,
  })
  return failure("upstream", safe.message)
}
