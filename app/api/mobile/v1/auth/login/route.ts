import { loginSchema } from "@/schemas/auth.schema"
import { authService } from "@/services/auth.service"
import { rateLimit } from "@/lib/rate-limiter"
import { AUTH_CONFIG } from "@/config/auth.config"
import { getClientIp } from "@/lib/client-ip"
import { signMobileToken } from "@/lib/mobile-token"
import { MobileApiError, mobileRoute, readJson, serializeSession } from "@/lib/mobile-api"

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
  const { LOGIN, LOGIN_PER_ACCOUNT } = AUTH_CONFIG.RATE_LIMIT
  const [perIp, perAccount] = await Promise.all([
    rateLimit(`login:${ip}:${email}`, LOGIN.window, LOGIN.max),
    rateLimit(`login-account:${email}`, LOGIN_PER_ACCOUNT.window, LOGIN_PER_ACCOUNT.max),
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
