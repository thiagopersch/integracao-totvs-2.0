import { issueMobileToken } from "@/lib/mobile-session-token"
import { mobileRoute, requireMobileSession, serializeSession } from "@/lib/mobile-api"

/**
 * Renews the token (sliding expiry) and returns the current profile. Keeps the original sign-in time,
 * so a password change still revokes the renewed token. Allowed while a password reset is pending:
 * the app needs the profile to show the reset screen.
 */
export const POST = mobileRoute(async (request) => {
  const session = await requireMobileSession(request)
  const { token, expiresAt } = await issueMobileToken(session.user.id, session.authAt)
  return { token, expiresAt, user: serializeSession(session) }
})
