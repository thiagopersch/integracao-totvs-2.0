import { listRubeusClients } from "@/actions/rubeus-history"
import { rateLimit } from "@/lib/rate-limiter"
import { listEnvironments, login } from "@/lib/rubeus-account/server/account"
import { matchClients } from "@/lib/rubeus-account/server/match"
import { accountCookies, authorizeRubeus, failure, handleFailure, json, logSuccess, rubeusHttpFor, unauthorized } from "@/lib/rubeus-account/server/route"
import { sealTicket } from "@/lib/rubeus-account/server/ticket"
import type { RubeusLoginResponse } from "@/lib/rubeus-account/types"
import { rubeusLoginSchema } from "@/schemas/rubeus-account.schema"

// No `dynamic`/`runtime` segment config — incompatible with this project's `cacheComponents`;
// reading the session (auth()) already makes this route request-time.

const LOGIN_WINDOW_MS = 15 * 60_000
const LOGIN_MAX = 5

/**
 * "Entrar na Rubeus". A Route Handler rather than a Server Action so the password is never part of
 * a logged function call. Nothing is stored: the answer is the only copy of the session.
 */
export async function POST(request: Request) {
  const ctx = await authorizeRubeus()
  if (!ctx) return unauthorized()

  const parsed = rubeusLoginSchema.safeParse(await request.json().catch(() => undefined))
  if (!parsed.success) return failure("invalid_input", parsed.error.issues[0]?.message ?? "Dados inválidos")

  // Rubeus runs in production: repeated attempts stop here.
  if (!(await rateLimit(`rubeus-login:${ctx.userId}`, LOGIN_WINDOW_MS, LOGIN_MAX)).allowed) {
    return failure("rate_limited", "Muitas tentativas de login na Rubeus. Aguarde 15 minutos.")
  }

  try {
    const http = await rubeusHttpFor(ctx.organizationId)
    const account = await login(http, parsed.data)
    const environments = await listEnvironments(http)
    const clients = matchClients(await listRubeusClients(), environments)
    await logSuccess(ctx, "login", { ambientes: environments.length, clientes: clients.length })
    return json({ account, clients, ticket: sealTicket(ctx.userId, accountCookies(http.jar)) } satisfies RubeusLoginResponse)
  } catch (error) {
    return handleFailure(ctx, "login", error)
  }
}
