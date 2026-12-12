import { cache } from "react"
import { headers } from "next/headers"
import { auth } from "@/auth"
import { bearerToken } from "@/lib/mobile-token"
import { resolveMobileSession } from "@/lib/mobile-auth"

export type RequestContext = {
  userId: string
  email: string
  role: string
  organizationId: string
  permissions: string[]
  allowedClientIds: string[]
}

export class PasswordChangeRequiredError extends Error {
  constructor() {
    super("Redefina sua senha para continuar")
    this.name = "PasswordChangeRequiredError"
  }
}

/**
 * Memoized per request (React `cache`): a page and the 5–10 lookup actions it awaits used to each
 * decode the session (and possibly hit the DB) separately.
 */
export const getRequestContext = cache(async function getRequestContext(): Promise<RequestContext> {
  // Mobile app (app/api/mobile): `Authorization: Bearer <token>` instead of the session cookie. The
  // proxy only lets cookie-less requests through on /api/mobile, so elsewhere this changes nothing.
  const token = bearerToken(await headers())
  if (token) {
    const mobile = await resolveMobileSession(token)
    if (!mobile) throw new Error("Contexto de autenticação ausente")
    if (mobile.user.changePassword) throw new PasswordChangeRequiredError()
    return {
      userId: mobile.user.id,
      email: mobile.user.email,
      role: mobile.user.role,
      organizationId: mobile.user.organizationId,
      permissions: mobile.permissions,
      allowedClientIds: mobile.allowedClientIds,
    }
  }

  const session = await auth()
  if (!session?.user) {
    throw new Error("Contexto de autenticação ausente")
  }
  // The proxy only redirects pages: Server Actions posted to /reset-password itself would still run.
  if (session.user.changePassword) throw new PasswordChangeRequiredError()

  return {
    userId: session.user.id,
    email: session.user.email || "",
    role: session.user.role,
    organizationId: session.user.organizationId,
    permissions: session.user.permissions || [],
    allowedClientIds: session.user.allowedClientIds || [],
  }
})

export async function getCurrentOrganizationId(): Promise<string> {
  const { organizationId } = await getRequestContext()
  return organizationId
}
