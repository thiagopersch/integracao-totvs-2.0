/** Server-side plumbing shared by the Agenda route handlers and actions. */
import { cookies } from "next/headers"
import { NextResponse } from "next/server"
import type { z } from "zod"
import { DEFAULT_TIME_ZONE, TIME_ZONE_COOKIE } from "@/lib/agenda/dates"
import { currentTimeZone, runInTimeZone } from "@/lib/agenda/zone-context"
import { authorizeRoute } from "@/lib/api-auth"
import { ClientAccessDeniedError } from "@/lib/client-access"
import { logger } from "@/lib/logger"
import { isMissingTableError } from "@/lib/prisma-errors"
import type { RequestContext } from "@/lib/tenant"
import { GoogleCalendarError, type CalendarErrorCode } from "@/lib/google-calendar/types"
import { googleCalendarService, type CalendarSession } from "@/services/google-calendar.service"

const STATUS: Record<CalendarErrorCode, number> = {
  NOT_CONNECTED: 409,
  NOT_CONFIGURED: 409,
  REAUTH: 409,
  CONFLICT: 409,
  NOT_FOUND: 404,
  FORBIDDEN: 403,
  RATE_LIMIT: 429,
  UNKNOWN: 502,
}

export function describeAgendaError(error: unknown): { message: string; code: CalendarErrorCode; status: number } {
  if (error instanceof GoogleCalendarError)
    return { message: error.message, code: error.code, status: STATUS[error.code] }
  if (error instanceof ClientAccessDeniedError) return { message: error.message, code: "FORBIDDEN", status: 403 }
  if (isMissingTableError(error)) {
    return { message: "Banco de dados desatualizado: aplique as migrations.", code: "NOT_CONFIGURED", status: 503 }
  }
  logger.error("Falha na agenda", { error: (error as Error).message })
  return { message: (error as Error).message || "Falha na agenda", code: "UNKNOWN", status: 500 }
}

/** Runs `work` in the time zone the person's screen is using. */
export async function inRequestTimeZone<T>(work: () => Promise<T>): Promise<T> {
  // Already chosen by the caller (the mobile RPC runs the action inside the app's zone): keep it.
  if (currentTimeZone()) return work()
  const zone = (await cookies()).get(TIME_ZONE_COOKIE)?.value ?? DEFAULT_TIME_ZONE
  return runInTimeZone(zone, work)
}

const NO_STORE = { "Cache-Control": "private, no-store" }

/** A read on the signed-in user's calendar. Reads are routes so the browser can run and cancel them in parallel. */
export async function agendaRead<T>(
  read: (ctx: RequestContext, session: CalendarSession) => Promise<T>,
  permission: [string, string] = ["agenda", "read"]
) {
  const { ctx, denied } = await authorizeRoute(...permission)
  if (denied) return denied
  try {
    const session = await googleCalendarService.open(ctx.userId, ctx.organizationId)
    return NextResponse.json(await inRequestTimeZone(() => read(ctx, session)), { headers: NO_STORE })
  } catch (error) {
    const { message, code, status } = describeAgendaError(error)
    return NextResponse.json({ error: message, code }, { status, headers: NO_STORE })
  }
}

/** POST body validated with `schema`: e-mail addresses and search terms stay out of URLs. */
export async function agendaQuery<S extends z.ZodType, T>(
  request: Request,
  schema: S,
  read: (input: z.infer<S>, ctx: RequestContext, session: CalendarSession) => Promise<T>
) {
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos" },
      { status: 400, headers: NO_STORE }
    )
  }
  return agendaRead((ctx, session) => read(parsed.data, ctx, session))
}
