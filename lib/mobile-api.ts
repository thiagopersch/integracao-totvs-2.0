import { NextResponse, type NextRequest } from "next/server"
import { ForbiddenError } from "@/lib/rbac"
import { PasswordChangeRequiredError } from "@/lib/tenant"
import { bearerToken } from "@/lib/mobile-token"
import { resolveMobileSession, type MobileSession } from "@/lib/mobile-auth"
import { logger } from "@/lib/logger"
import type { Period } from "@/lib/period"

/**
 * Shared plumbing of app/api/mobile/v1/*. The handlers reuse the web's Server Actions and services
 * as plain functions — same validation, permissions, client scope, audit and side effects — and only
 * translate HTTP ⇄ the actions' `{ success, error }` results. Errors always come back as
 * `{ error: string, code: string, errors?: Record<string, string[]> }`.
 */

export class MobileApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public extra?: Record<string, unknown>
  ) {
    super(message)
    this.name = "MobileApiError"
  }
}

function errorResponse(error: unknown) {
  if (error instanceof MobileApiError) {
    return NextResponse.json({ error: error.message, code: error.code, ...error.extra }, { status: error.status })
  }
  if (error instanceof PasswordChangeRequiredError) {
    return NextResponse.json({ error: error.message, code: "PASSWORD_CHANGE_REQUIRED" }, { status: 403 })
  }
  if (error instanceof ForbiddenError) {
    return NextResponse.json({ error: "Você não tem permissão para esta ação.", code: "FORBIDDEN" }, { status: 403 })
  }
  if (error instanceof Error && error.message === "Contexto de autenticação ausente") {
    return NextResponse.json({ error: "Sessão expirada. Entre novamente.", code: "UNAUTHORIZED" }, { status: 401 })
  }
  logger.error("Mobile API error", { error: error instanceof Error ? error.message : String(error) })
  return NextResponse.json(
    { error: "Erro inesperado no servidor. Tente novamente.", code: "SERVER_ERROR" },
    { status: 500 }
  )
}

type Handler<P> = (request: NextRequest, params: P) => Promise<unknown>

/** Wraps a handler: a returned value is sent as JSON (a Response as is), a thrown error is mapped. */
export function mobileRoute<P = Record<string, never>>(handler: Handler<P>) {
  return async (request: NextRequest, context: { params: Promise<P> }) => {
    try {
      const result = await handler(request, await context.params)
      if (result instanceof Response) return result
      return NextResponse.json(result ?? { ok: true }, { headers: { "Cache-Control": "no-store" } })
    } catch (error) {
      return errorResponse(error)
    }
  }
}

/** The signed-in user of the request (for handlers that don't go through an action). */
export async function requireMobileSession(request: NextRequest): Promise<MobileSession> {
  const token = bearerToken(request.headers)
  const session = token ? await resolveMobileSession(token) : null
  if (!session) throw new MobileApiError(401, "UNAUTHORIZED", "Sessão expirada. Entre novamente.")
  return session
}

/** Same as requireMobileSession, but refuses a session that must still change its password. */
export async function requireActiveMobileSession(request: NextRequest): Promise<MobileSession> {
  const session = await requireMobileSession(request)
  if (session.user.changePassword) throw new PasswordChangeRequiredError()
  return session
}

export async function readJson<T = Record<string, unknown>>(request: NextRequest): Promise<T> {
  try {
    const body = await request.json()
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("not an object")
    return body as T
  } catch {
    throw new MobileApiError(400, "INVALID_BODY", "Corpo da requisição inválido.")
  }
}

type FormValue = string | number | boolean | null | undefined | string[] | Record<string, unknown>

/**
 * JSON body → the FormData the Server Actions parse. Arrays become repeated keys (`getAll`; an empty
 * one is left out, never posted as [""] — an empty id would reach the database), objects are
 * JSON-encoded (e.g. a demand's `recurrence`), null becomes "" (= clear), undefined is left out
 * (= keep, on updates).
 */
export function toFormData(body: Record<string, FormValue>): FormData {
  const form = new FormData()
  for (const [key, value] of Object.entries(body)) {
    if (value === undefined) continue
    if (Array.isArray(value)) {
      for (const item of value) if (item !== "") form.append(key, String(item))
    } else if (value === null) form.append(key, "")
    else if (typeof value === "object") form.append(key, JSON.stringify(value))
    else form.append(key, String(value))
  }
  return form
}

type ActionResult = {
  success: boolean
  error?: string
  errors?: unknown
  needsConfirmation?: boolean
  [key: string]: unknown
}

/** An action's `{ success: false }` → 409 (needs the user's confirmation) or 422 (validation/rule). */
export function unwrapAction<T extends ActionResult>(result: T): Exclude<T, { needsConfirmation: true }> {
  if (result.success) return result as Exclude<T, { needsConfirmation: true }>
  if (result.needsConfirmation) {
    const { exceed, occurrences } = result
    throw new MobileApiError(409, "NEEDS_CONFIRMATION", "As horas do contrato serão ultrapassadas.", {
      exceed,
      occurrences,
    })
  }
  throw new MobileApiError(422, "VALIDATION", result.error || "Não foi possível concluir a operação.", {
    errors: cleanFieldErrors(result.errors),
  })
}

/**
 * The actions return zod `fieldErrors`; keeps only the fields that have messages. A list sent empty
 * is left out of the FormData (see toFormData), so zod reports zod's own English "expected array"
 * instead of the schema's message — shown as a required field.
 */
function cleanFieldErrors(errors: unknown): Record<string, string[]> | undefined {
  if (!errors || typeof errors !== "object") return undefined
  const entries = Object.entries(errors as Record<string, unknown>).flatMap(([field, messages]) =>
    Array.isArray(messages) && messages.length > 0
      ? [
          [
            field,
            messages.map((m) =>
              typeof m === "string" && m.startsWith("Invalid input") ? "Campo obrigatório" : String(m)
            ),
          ],
        ]
      : []
  )
  return Object.fromEntries(entries)
}

/** `?year=2026&month=12` → Period (month optional); nothing/invalid → null (= all periods). */
export function periodFromQuery(searchParams: URLSearchParams): Period | null {
  const year = Number(searchParams.get("year"))
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return null
  const month = Number(searchParams.get("month"))
  return { year, month: Number.isInteger(month) && month >= 1 && month <= 12 ? month : undefined }
}

export function pageFromQuery(searchParams: URLSearchParams, defaultSize = 20) {
  const page = Math.max(1, Math.floor(Number(searchParams.get("page")) || 1))
  const pageSize = Math.min(50, Math.max(1, Math.floor(Number(searchParams.get("pageSize")) || defaultSize)))
  return { page, pageSize }
}

/** The public profile the app keeps on the device. */
export function serializeSession(session: MobileSession) {
  const { user } = session
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    image: user.image,
    role: user.role,
    changePassword: user.changePassword,
    themeColor: user.themeColor,
    permissions: session.permissions,
  }
}
