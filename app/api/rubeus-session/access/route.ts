import { listRubeusClients } from "@/actions/rubeus-history"
import { hasPermission } from "@/lib/permissions"
import { noCrmLinkMessage, resolveCrmLink } from "@/lib/rubeus-crm/link"
import { listEnvironments, openEnrollmentPortal, openIntegrator } from "@/lib/rubeus-account/server/account"
import { INTEGRATOR_ORIGIN } from "@/lib/rubeus-account/server/http"
import { findEnvironment } from "@/lib/rubeus-account/server/match"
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
import { openTicket, sealIntegratorSession, sealTicket } from "@/lib/rubeus-account/server/ticket"
import type { RubeusAccessResponse } from "@/lib/rubeus-account/types"
import { rubeusAccessSchema } from "@/schemas/rubeus-account.schema"

/**
 * "Acessar": opens "Inscrições e matrículas" of one client and returns the portal admin cookie, or
 * "Integração TOTVS" and returns its session, encrypted. The environment is looked up here from the CRM link registered for the client or its branch — no URL from the browser.
 */
export async function POST(request: Request) {
  const ctx = await authorizeRubeus()
  if (!ctx) return unauthorized()

  const parsed = rubeusAccessSchema.safeParse(await request.json().catch(() => undefined))
  if (!parsed.success) return failure("invalid_input", parsed.error.issues[0]?.message ?? "Dados inválidos")
  const { ticket, clientId, crmId, app } = parsed.data
  if (app === "integrator" && !hasPermission(ctx.permissions, "integrator_logs", "read")) return unauthorized()

  try {
    // `listRubeusClients` is already limited to the user's client scope.
    const client = (await listRubeusClients()).find((c) => c.id === clientId)
    if (!client) return failure("forbidden", "Cliente não permitido")

    const link = resolveCrmLink(client, crmId)
    if (!link) return failure("forbidden", noCrmLinkMessage(client))

    const { cookies, expiresAt } = openTicket(ticket, ctx.userId)
    const http = await rubeusHttpFor(ctx.organizationId, cookies)
    const environment = findEnvironment(link, await listEnvironments(http))
    if (!environment) return failure("forbidden", "A sua conta Rubeus não tem acesso ao CRM cadastrado neste cliente")
    if (environment.blocked) return failure("forbidden", "A Rubeus está com o acesso a este ambiente desabilitado")

    const cookie =
      app === "integrator"
        ? sealIntegratorSession(ctx.userId, {
            clientId,
            identity: await openIntegrator(http, environment),
            cookies: http.jar.forUrl(INTEGRATOR_ORIGIN),
            expiresAt,
          })
        : await openEnrollmentPortal(http, environment)
    await logSuccess(ctx, "acessar", { clientId, app })
    // Same expiry as the login: accessing clients doesn't extend the account session.
    return json({
      cookie,
      ticket: sealTicket(ctx.userId, accountCookies(http.jar), expiresAt),
    } satisfies RubeusAccessResponse)
  } catch (error) {
    return handleFailure(ctx, "acessar", error, clientId)
  }
}
