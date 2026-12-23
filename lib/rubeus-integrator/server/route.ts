import { requirePermission } from "@/lib/rbac"
import type { IntegratorIdentity } from "@/lib/rubeus-account/server/account"
import { failure, handleFailure, logSuccess, rubeusHttpFor, unauthorized } from "@/lib/rubeus-account/server/route"
import type { RubeusHttp } from "@/lib/rubeus-account/server/http"
import { openIntegratorSession } from "@/lib/rubeus-account/server/ticket"
import { LOGS_MIN_TIMEOUT_MS } from "@/lib/rubeus-integrator/server/api"
import type { RequestContext } from "@/lib/tenant"
import type { z } from "zod"

/**
 * Plumbing of the `/api/rubeus-integrator` handlers. The answer is streamed: the log list easily
 * passes the 4.5 MB a buffered response may have on Vercel.
 */
export async function integratorRequest<T extends { session: string }>(
  request: Request,
  step: string,
  schema: z.ZodType<T>,
  run: (
    http: RubeusHttp,
    identity: IntegratorIdentity,
    input: T
  ) => Promise<{ data: unknown; summary: Record<string, number> }>
) {
  let ctx: RequestContext
  try {
    ctx = await requirePermission("integrator_logs", "read")
  } catch {
    return unauthorized()
  }

  const parsed = schema.safeParse(await request.json().catch(() => undefined))
  if (!parsed.success) return failure("invalid_input", parsed.error.issues[0]?.message ?? "Dados inválidos")

  let clientId: string | undefined
  try {
    const session = openIntegratorSession(parsed.data.session, ctx.userId)
    clientId = session.clientId
    // The sealed session outlives a change of access: a client taken from the user stops here.
    if (!ctx.allowedClientIds.includes(clientId)) return failure("forbidden", "Cliente não permitido")
    const http = await rubeusHttpFor(ctx.organizationId, session.cookies, LOGS_MIN_TIMEOUT_MS, request.signal)
    const { data, summary } = await run(http, session.identity, parsed.data)
    await logSuccess(ctx, step, { clientId, ...summary })
    return new Response(new Blob([JSON.stringify(data)]).stream(), {
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    })
  } catch (error) {
    // Cancelled by the user: nothing to report as a failure.
    if (request.signal.aborted) return new Response(null, { status: 499 })
    return handleFailure(ctx, step, error, clientId)
  }
}
