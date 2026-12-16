import { cache } from "react"
import { headers } from "next/headers"
import { auth } from "@/auth"
import { bearerToken } from "@/lib/mobile-token"
import { resolveMobileSession } from "@/lib/mobile-auth"
import { resolveUserScope } from "@/lib/user-scope"

export type RequestContext = {
  userId: string
  email: string
  role: string
  organizationId: string
  permissions: string[]
  /** Clients the user can see. For an ADMIN: every active client of the organization. */
  allowedClientIds: string[]
  /** ADMIN sees everything of the organization (all clients, and rows owned by any user). */
  isAdmin: boolean
  /** Released clients where the user is not restricted to specific branches (see lib/user-scope.ts). */
  unrestrictedBranchClientIds: string[]
  /** Branches the user is restricted to, inside the clients that have a restriction. */
  allowedBranchIds: string[]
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
    const scope = await resolveUserScope({
      userId: mobile.user.id,
      organizationId: mobile.user.organizationId,
      role: mobile.user.role,
      releasedClientIds: mobile.allowedClientIds,
    })
    return {
      userId: mobile.user.id,
      email: mobile.user.email,
      role: mobile.user.role,
      organizationId: mobile.user.organizationId,
      permissions: mobile.permissions,
      ...scope,
    }
  }

  const session = await auth()
  if (!session?.user) {
    throw new Error("Contexto de autenticação ausente")
  }
  // The proxy only redirects pages: Server Actions posted to /reset-password itself would still run.
  if (session.user.changePassword) throw new PasswordChangeRequiredError()

  const scope = await resolveUserScope({
    userId: session.user.id,
    organizationId: session.user.organizationId,
    role: session.user.role,
    releasedClientIds: session.user.allowedClientIds || [],
  })
  return {
    userId: session.user.id,
    email: session.user.email || "",
    role: session.user.role,
    organizationId: session.user.organizationId,
    permissions: session.user.permissions || [],
    ...scope,
  }
})

export async function getCurrentOrganizationId(): Promise<string> {
  const { organizationId } = await getRequestContext()
  return organizationId
}
