import { parseCookieString } from "@/lib/ps-docs/credential"
import { createRubeusClient, type RubeusClient } from "@/lib/ps-docs/server/rubeus-client"
import {
  listEnvironments,
  login,
  openEnrollmentPortal,
  type RubeusEnvironment,
} from "@/lib/rubeus-account/server/account"
import { CookieJar, type StoredCookie } from "@/lib/rubeus-account/server/cookie-jar"
import { createRubeusHttp, LOGIN_ORIGIN } from "@/lib/rubeus-account/server/http"

/**
 * Everything the daily routine asks of Rubeus before reading logs, behind one interface so tests
 * run against a fake. Only the account cookies are handed back; CRM and portal cookies are dropped.
 */
export interface RoutineGateway {
  signIn(credentials: {
    email: string
    password: string
  }): Promise<{ cookies: StoredCookie[]; environments: RubeusEnvironment[] }>
  openPortal(
    cookies: StoredCookie[],
    environment: RubeusEnvironment
  ): Promise<{ client: RubeusClient; cookies: StoredCookie[] }>
}

export function rubeusGateway(timeoutMs: number): RoutineGateway {
  const session = (cookies: StoredCookie[] = []) => createRubeusHttp(new CookieJar(cookies), { timeoutMs })
  return {
    async signIn(credentials) {
      const http = session()
      await login(http, credentials)
      const environments = await listEnvironments(http)
      return { cookies: http.jar.forUrl(LOGIN_ORIGIN), environments }
    },
    async openPortal(cookies, environment) {
      const http = session(cookies)
      // Same sequence as the manual "Acessar" (`/api/rubeus-session/access`), the one proven against
      // Rubeus: read the environments again in this session right before `accesslog`. Without it
      // `accesslog` answered as an expired session even right after a successful login.
      const current = (await listEnvironments(http)).find((e) => e.id === environment.id) ?? environment
      const cookie = await openEnrollmentPortal(http, current)
      return {
        client: createRubeusClient(parseCookieString(cookie), { concurrency: 2, timeoutMs }),
        cookies: http.jar.forUrl(LOGIN_ORIGIN),
      }
    },
  }
}
