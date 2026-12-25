import { authService } from "@/services/auth.service"
import { passwordSchema } from "@/lib/validators"
import { rateLimit } from "@/lib/rate-limiter"
import { securitySettingsService } from "@/services/security-settings.service"
import { issueMobileToken } from "@/lib/mobile-session-token"
import { resolveMobileSession } from "@/lib/mobile-auth"
import { MobileApiError, mobileRoute, readJson, requireActiveMobileSession, serializeSession } from "@/lib/mobile-api"

/**
 * Profile "Alterar senha". Changing the password revokes every session opened before it (web and
 * mobile, this token included), so a new token is returned for this device.
 */
export const POST = mobileRoute(async (request) => {
  const session = await requireActiveMobileSession(request)
  const body = await readJson<{ currentPassword?: unknown; newPassword?: unknown }>(request)
  const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : ""
  if (!currentPassword) {
    throw new MobileApiError(422, "VALIDATION", "Informe a senha atual.", {
      errors: { currentPassword: ["Informe a senha atual"] },
    })
  }
  const parsed = passwordSchema(true).safeParse(body.newPassword)
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Senha inválida"
    throw new MobileApiError(422, "VALIDATION", message, { errors: { newPassword: [message] } })
  }

  const { changePasswordMaxAttempts, changePasswordWindowMinutes } = await securitySettingsService.getForUser(session.user.id)
  const window = changePasswordWindowMinutes * 60 * 1000
  if (!(await rateLimit(`change-password:${session.user.id}`, window, changePasswordMaxAttempts)).allowed) {
    throw new MobileApiError(429, "RATE_LIMITED", "Muitas tentativas. Tente novamente mais tarde.")
  }

  const result = await authService.changePassword(session.user.id, currentPassword, parsed.data)
  if (!result.success) {
    const message = result.error ?? "Não foi possível alterar a senha."
    throw new MobileApiError(422, "VALIDATION", message, { errors: { currentPassword: [message] } })
  }

  const { token, expiresAt } = await issueMobileToken(session.user.id)
  const fresh = await resolveMobileSession(token)
  return { token, expiresAt, user: serializeSession(fresh ?? session) }
})
