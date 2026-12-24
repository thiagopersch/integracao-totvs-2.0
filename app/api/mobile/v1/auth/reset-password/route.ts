import { authService } from "@/services/auth.service"
import { resetPasswordSchema } from "@/schemas/auth.schema"
import { issueMobileToken } from "@/lib/mobile-session-token"
import { resolveMobileSession } from "@/lib/mobile-auth"
import { MobileApiError, mobileRoute, readJson, requireMobileSession, serializeSession } from "@/lib/mobile-api"

/**
 * Forced password reset (temporary password set by an admin): the only call allowed while
 * `changePassword` is on. Returns a new token, since the reset revokes the current one.
 */
export const POST = mobileRoute(async (request) => {
  const session = await requireMobileSession(request)
  const body = await readJson<{ newPassword?: unknown; confirmPassword?: unknown }>(request)
  const parsed = resetPasswordSchema.safeParse({ newPassword: body.newPassword, confirmPassword: body.confirmPassword })
  if (!parsed.success) {
    throw new MobileApiError(422, "VALIDATION", parsed.error.issues[0]?.message ?? "Dados inválidos", {
      errors: parsed.error.flatten().fieldErrors,
    })
  }

  const result = await authService.completeForcedReset(session.user.id, parsed.data.newPassword)
  if (!result.success)
    throw new MobileApiError(422, "VALIDATION", result.error, { errors: { newPassword: [result.error] } })

  const { token, expiresAt } = await issueMobileToken(session.user.id)
  const fresh = await resolveMobileSession(token)
  if (!fresh) throw new MobileApiError(401, "UNAUTHORIZED", "Sessão expirada. Entre novamente.")
  return { token, expiresAt, user: serializeSession(fresh) }
})
