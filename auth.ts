import { cache } from "react"
import NextAuth, { CredentialsSignin } from "next-auth"
import Credentials from "next-auth/providers/credentials"
import { authService } from "@/services/auth.service"
import { loginSchema } from "@/schemas/auth.schema"
import { twoFactorService } from "@/services/two-factor.service"
import { loginHistoryService } from "@/services/login-history.service"
import { twoFactorErrorCode, type TwoFactorMethod, type TwoFactorProblem } from "@/lib/two-factor"
import { AUTH_CONFIG } from "@/config/auth.config"
import { rateLimit } from "@/lib/rate-limiter"
import { logger } from "@/lib/logger"
import { securitySettingsService } from "@/services/security-settings.service"

/** The account hit its login limit: carries the minutes left so the screen can say so. */
class TooManyAttemptsError extends CredentialsSignin {
  constructor(minutes: number) {
    super()
    this.code = `rate_limited:${minutes}`
  }
}

/** The password was right; the second step is pending or failed. */
class TwoFactorError extends CredentialsSignin {
  constructor(method: TwoFactorMethod, problem: TwoFactorProblem) {
    super()
    this.code = twoFactorErrorCode(method, problem)
  }
}

/** Memoized per render: a page calls auth() several times (layout, actions it awaits). */
const readAccessStamp = cache((userId: string) => authService.getAccessStamp(userId))

async function accessChanged(userId: string, knownStamp: number | undefined) {
  try {
    return (await readAccessStamp(userId)) !== knownStamp
  } catch (error) {
    // A database hiccup must not sign people out — the periodic refresh still applies.
    logger.warn("Session access check failed", { userId, error: (error as Error).message })
    return false
  }
}

export const { handlers, auth, signIn, signOut, unstable_update } = NextAuth({
  trustHost: true,
  session: {
    strategy: "jwt",
    maxAge: AUTH_CONFIG.SESSION_COOKIE_MAX_AGE,
  },
  pages: {
    signIn: "/login",
  },
  providers: [
    Credentials({
      credentials: {
        email: {},
        password: {},
      },
      async authorize(credentials, request) {
        const parsed = loginSchema.safeParse(credentials)
        if (!parsed.success) return null

        // Enforced here too (not only in loginAction): /api/auth/callback/credentials can be posted to
        // directly, bypassing the Server Action. Admin-editable (/admin/settings?tab=security).
        const { loginPerAccountMaxAttempts, loginPerAccountWindowMinutes } = await securitySettingsService.getForEmail(parsed.data.email)
        const limited = await rateLimit(
          `login-account:${parsed.data.email.toLowerCase()}`,
          loginPerAccountWindowMinutes * 60 * 1000,
          loginPerAccountMaxAttempts
        )
        if (!limited.allowed) {
          throw new TooManyAttemptsError(Math.max(1, Math.ceil((limited.resetAt - Date.now()) / 60_000)))
        }

        const result = await authService.login(parsed.data)
        if (!result) return null

        const { code, codeByEmail } = credentials as { code?: unknown; codeByEmail?: unknown }
        const second = await twoFactorService.challenge(
          { ...result.user, memberships: result.memberships },
          typeof code === "string" ? code.trim() : undefined,
          codeByEmail === "true"
        )
        if (!second.ok) throw new TwoFactorError(second.method, second.problem)
        await loginHistoryService.record(result.user.id, "web", request.headers)

        return {
          id: result.user.id,
          name: result.user.name,
          email: result.user.email,
          image: result.user.image,
          role: result.user.role,
          organizationId: result.user.organizationId,
          permissions: result.permissions,
          allowedClientIds: result.allowedClientIds,
          changePassword: result.user.changePassword,
          themeColor: result.user.themeColor,
          accessStamp: result.accessStamp,
          chooseOrganization: result.memberships.length > 1,
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger, session }) {
      if (user?.id) {
        token.id = user.id
        token.role = user.role
        token.organizationId = user.organizationId
        token.permissions = user.permissions
        token.allowedClientIds = user.allowedClientIds
        token.changePassword = user.changePassword
        token.themeColor = user.themeColor ?? null
        token.accessStamp = user.accessStamp
        token.chooseOrganization = user.chooseOrganization
        token.authAt = Date.now()
        token.refreshedAt = Date.now()
        return token
      }

      if (token.id) {
        // Idle for longer than the admin allows: sign out. `refreshedAt` moves at least once per
        // refresh interval while the session is in use.
        const { sessionIdleHours } = await securitySettingsService.get(token.organizationId)
        if (token.refreshedAt && Date.now() - token.refreshedAt > sessionIdleHours * 3_600_000) return null

        // Re-read role/permissions/client access from the DB only when something changed (one cheap
        // stamp read per request, instead of the ~6 queries of a full refresh), on `update()` from
        // the client, or once per interval.
        const fresh = Date.now() - (token.refreshedAt ?? 0) < AUTH_CONFIG.SESSION_REFRESH_INTERVAL_MS
        if (fresh && trigger !== "update" && !(await accessChanged(token.id, token.accessStamp))) return token

        // Tokens issued before `authAt` existed: fall back to their issue time.
        token.authAt ??= typeof token.iat === "number" ? token.iat * 1000 : Date.now()
        // `update()` may name another organization: refreshSession only takes it if the account belongs to it.
        const named = trigger === "update" ? (session as { user?: { organizationId?: unknown } } | undefined)?.user?.organizationId : undefined
        const wanted = typeof named === "string" ? named : undefined
        if (wanted) token.chooseOrganization = false
        const refreshed = await authService.refreshSession(token.id, token.authAt, wanted ?? token.organizationId)
        if (!refreshed) {
          // Usuário deletado/desativado, organização inexistente, ou senha trocada/resetada depois
          // deste login — invalida a sessão em vez de manter um `organizationId` órfão ou uma sessão
          // antiga circulando.
          return null
        }
        // The header reads name and photo from the session: keep them current after a profile change.
        token.name = refreshed.user.name
        token.picture = refreshed.user.image
        token.role = refreshed.user.role
        token.organizationId = refreshed.user.organizationId
        token.permissions = refreshed.permissions
        token.allowedClientIds = refreshed.allowedClientIds
        token.changePassword = refreshed.user.changePassword
        token.themeColor = refreshed.user.themeColor
        token.accessStamp = refreshed.accessStamp
        token.refreshedAt = Date.now()
      }
      return token
    },
    async session({ session, token }) {
      session.user.id = token.id
      session.user.role = token.role
      session.user.organizationId = token.organizationId
      session.user.permissions = token.permissions ?? []
      session.user.allowedClientIds = token.allowedClientIds ?? []
      session.user.changePassword = token.changePassword
      session.user.themeColor = token.themeColor ?? null
      session.user.chooseOrganization = token.chooseOrganization ?? false
      return session
    },
  },
})
