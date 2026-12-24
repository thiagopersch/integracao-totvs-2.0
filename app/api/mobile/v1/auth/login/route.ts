import { loginSchema } from "@/schemas/auth.schema"
import { authService } from "@/services/auth.service"
import { rateLimit } from "@/lib/rate-limiter"
import { AUTH_CONFIG } from "@/config/auth.config"
import { getClientIp } from "@/lib/client-ip"
import { signMobileToken } from "@/lib/mobile-token"
import { MobileApiError, mobileRoute, readJson, serializeSession } from "@/lib/mobile-api"
import { securitySettingsService } from "@/services/security-settings.service"

/** E-mail + password → Bearer token. Same limits as the web login (per IP + account, and per account). */
export const POST = mobileRoute(async (request) => {
  const body = await readJson<{ email?: unknown; password?: unknown }>(request)
  const parsed = loginSchema.safeParse({ email: body.email, password: body.password })
  if (!parsed.success) {
    throw new MobileApiError(422, "VALIDATION", "Informe um e-mail válido e a senha.", {
      errors: parsed.error.flatten().fieldErrors,
    })
  }

  const email = parsed.data.email.toLowerCase()
  const ip = getClientIp(request.headers)
  const { LOGIN } = AUTH_CONFIG.RATE_LIMIT
  // Per-account limit is admin-editable (/admin/settings?tab=security); per-IP+e-mail stays fixed.
  const { loginPerAccountMaxAttempts, loginPerAccountWindowMinutes } = await securitySettingsService.get()
  const [perIp, perAccount] = await Promise.all([
    rateLimit(`login:${ip}:${email}`, LOGIN.window, LOGIN.max),
    rateLimit(`login-account:${email}`, loginPerAccountWindowMinutes * 60 * 1000, loginPerAccountMaxAttempts),
  ])
  if (!perIp.allowed || !perAccount.allowed) {
    throw new MobileApiError(429, "RATE_LIMITED", "Muitas tentativas. Tente novamente mais tarde.")
  }

  const result = await authService.login(parsed.data, ip)
  if (!result) throw new MobileApiError(401, "INVALID_CREDENTIALS", "E-mail ou senha incorretos.")

  const { token, expiresAt } = await signMobileToken(result.user.id)
  return {
    token,
    expiresAt,
    user: serializeSession({
      user: result.user,
      permissions: result.permissions,
      allowedClientIds: result.allowedClientIds,
      authAt: Date.now(),
    }),
  }
})
