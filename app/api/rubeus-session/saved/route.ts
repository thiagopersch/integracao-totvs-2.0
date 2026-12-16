import { listRubeusClients } from "@/actions/rubeus-history"
import { hasPermission } from "@/lib/permissions"
import { rateLimit } from "@/lib/rate-limiter"
import { listEnvironments, login } from "@/lib/rubeus-account/server/account"
import { RubeusAccountError } from "@/lib/rubeus-account/server/errors"
import { matchClients } from "@/lib/rubeus-account/server/match"
import {
  accountCookies,
  authorizeRubeus,
  failure,
  handleFailure,
  json,
  logSuccess,
  rubeusHttpFor,
  unauthorized,
} from "@/lib/rubeus-account/server/route"
import { sealTicket } from "@/lib/rubeus-account/server/ticket"
import type { RubeusLoginResponse } from "@/lib/rubeus-account/types"
import { useRubeusCredentialSchema } from "@/schemas/rubeus-credential.schema"
import { rubeusCredentialService } from "@/services/rubeus-credential.service"

// No `dynamic`/`runtime` segment config — incompatible with this project's `cacheComponents`.

const LOGIN_WINDOW_MS = 15 * 60_000
const LOGIN_MAX = 5

/**
 * "Entrar com conta salva": same answer as `POST /api/rubeus-session`, but the e-mail and password
 * come from the encrypted account the team saved — they are decrypted here and go straight into the
 * login request. The browser only names the account; it never sees the password.
 */
export async function POST(request: Request) {
  const ctx = await authorizeRubeus()
  if (!ctx) return unauthorized()
  // Using a saved account is a permission of its own: knowing the Rubeus tools is not enough.
  if (!hasPermission(ctx.permissions, "rubeus_credentials", "use")) return unauthorized()

  const parsed = useRubeusCredentialSchema.safeParse(await request.json().catch(() => undefined))
  if (!parsed.success) return failure("invalid_input", parsed.error.issues[0]?.message ?? "Dados inválidos")

  // Same bucket as the typed login: Rubeus runs in production, repeated attempts stop here.
  if (!(await rateLimit(`rubeus-login:${ctx.userId}`, LOGIN_WINDOW_MS, LOGIN_MAX)).allowed) {
    return failure("rate_limited", "Muitas tentativas de login na Rubeus. Aguarde 15 minutos.")
  }

  try {
    // The owner id is mandatory: a saved account is only ever used by the user who saved it.
    const credential = await rubeusCredentialService
      .getForLogin(parsed.data.credentialId, ctx.organizationId, ctx.userId)
      .catch(() => {
        throw new RubeusAccountError("invalid_input", "Conta salva não encontrada ou inativa.")
      })
    const http = await rubeusHttpFor(ctx.organizationId)
    const account = await login(http, credential)
    const environments = await listEnvironments(http)
    const clients = matchClients(await listRubeusClients(), environments)
    await rubeusCredentialService.recordCheck(parsed.data.credentialId, ctx.organizationId, null, ctx.userId)
    await logSuccess(ctx, "login-saved", { ambientes: environments.length, clientes: clients.length })
    return json({
      account,
      clients,
      ticket: sealTicket(ctx.userId, accountCookies(http.jar)),
    } satisfies RubeusLoginResponse)
  } catch (error) {
    if (error instanceof RubeusAccountError && (error.kind === "credentials" || error.kind === "two_factor")) {
      await rubeusCredentialService.recordCheck(parsed.data.credentialId, ctx.organizationId, error.message, ctx.userId)
    }
    return handleFailure(ctx, "login-saved", error)
  }
}
