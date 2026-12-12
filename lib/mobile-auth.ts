import { cache } from "react"
import { authService } from "@/services/auth.service"
import { verifyMobileToken } from "@/lib/mobile-token"
import type { AuthUser } from "@/types/auth"

export type MobileSession = {
  user: AuthUser
  permissions: string[]
  allowedClientIds: string[]
  authAt: number
}

/**
 * The user behind a mobile Bearer token, re-read from the DB on every request (memoized per request):
 * role, permissions and client access are always current, and the token stops working as soon as the
 * user is deactivated/deleted or changes/resets the password after `authAt` — same rules as the
 * web session's refresh (authService.refreshSession).
 */
export const resolveMobileSession = cache(async (token: string): Promise<MobileSession | null> => {
  const claims = await verifyMobileToken(token)
  if (!claims) return null
  const refreshed = await authService.refreshSession(claims.userId, claims.authAt)
  if (!refreshed) return null
  return {
    user: refreshed.user,
    permissions: refreshed.permissions,
    allowedClientIds: refreshed.allowedClientIds,
    authAt: claims.authAt,
  }
})
