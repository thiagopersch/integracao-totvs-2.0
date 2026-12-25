import { loginSchema } from "@/schemas/auth.schema"
import { authService } from "@/services/auth.service"
import { rateLimit } from "@/lib/rate-limiter"
import { getClientIp } from "@/lib/client-ip"
import { issueMobileToken } from "@/lib/mobile-session-token"
import { MobileApiError, mobileRoute, readJson, serializeSession } from "@/lib/mobile-api"
import { securitySettingsService } from "@/services/security-settings.service"
import { loginHistoryService } from "@/services/login-history.service"
import { twoFactorService } from "@/services/two-factor.service"
import { TWO_FACTOR_MESSAGES } from "@/lib/two-factor"

/** E-mail + password → Bearer token. Same limits as the web login (per IP + account, and per account). */
export const POST = mobileRoute(async (request) => {
  const body = await readJson<{ email?: unknown; password?: unknown; code?: unknown; codeByEmail?: unknown }>(request)
  const parsed = loginSchema.safeParse({ email: body.email, password: body.password })
  if (!parsed.success) {
    throw new MobileApiError(422, "VALIDATION", "Informe um e-mail válido e a senha.", {
      errors: parsed.error.flatten().fieldErrors,
    })
  }

  const email = parsed.data.email.toLowerCase()
  const ip = getClientIp(request.headers)
  // Both limits are admin-editable (/admin/settings?tab=security).
  const policy = await securitySettingsService.getForEmail(email)
  const { loginPerAccountMaxAttempts, loginPerAccountWindowMinutes } = policy
  const [perIp, perAccount] = await Promise.all([
    rateLimit(`login:${ip}:${email}`, policy.loginPerIpWindowMinutes * 60 * 1000, policy.loginPerIpMaxAttempts),
    rateLimit(`login-account:${email}`, loginPerAccountWindowMinutes * 60 * 1000, loginPerAccountMaxAttempts),
  ])
  if (!perIp.allowed || !perAccount.allowed) {
    throw new MobileApiError(429, "RATE_LIMITED", "Muitas tentativas. Tente novamente mais tarde.")
  }

  const result = await authService.login(parsed.data, ip)
  if (!result) throw new MobileApiError(401, "INVALID_CREDENTIALS", "E-mail ou senha incorretos.")

  const code = typeof body.code === "string" ? body.code.trim() : undefined
  const second = await twoFactorService.challenge(result.user, code, body.codeByEmail === true)
  if (!second.ok) {
    throw new MobileApiError(401, `TWO_FACTOR_${second.problem.toUpperCase()}`, TWO_FACTOR_MESSAGES[second.problem], {
      method: second.method,
    })
  }

  await loginHistoryService.record(result.user.id, "mobile", request.headers)

  const { token, expiresAt } = await issueMobileToken(result.user.id)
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
