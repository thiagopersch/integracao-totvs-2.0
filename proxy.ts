import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { canOpenNavItem, findNavItemByPathname, getFirstAllowedRoute } from "@/lib/nav-items"
import { rateLimit } from "@/lib/rate-limiter"
import { AUTH_CONFIG } from "@/config/auth.config"
import { securitySettingsService } from "@/services/security-settings.service"
import { getClientIp } from "@/lib/client-ip"
import { bearerToken, verifyMobileToken } from "@/lib/mobile-token"

const PUBLIC_ROUTES = ["/login", "/forgot-password", "/api/auth"]
/** Share links (see lib/share): the visitor authenticates with the link's own signed cookie, never with
 *  an app session, so these skip the login redirect. `/s` is an exact match — a prefix would also
 *  let `/settings…` through. Each handler/page resolves the link itself (getShareContext). */
const SHARE_EXACT_ROUTES = ["/s"]
const SHARE_ROUTE_PREFIXES = ["/share/", "/api/share/"]
const isShareRoute = (pathname: string) =>
  SHARE_EXACT_ROUTES.includes(pathname) || SHARE_ROUTE_PREFIXES.some((prefix) => pathname.startsWith(prefix))
/** Machine-to-machine routes that authenticate themselves (QStash signature / CRON_SECRET, see
 *  lib/jobs/verify.ts): no session, no per-IP rate limit (QStash calls from shared IPs). */
const SELF_AUTHENTICATED_ROUTES = ["/api/jobs/", "/api/cron/"]

/** Legal texts, open to anyone (linked from the Google consent screen): the two fixed ones and /legal/<slug>. */
const LEGAL_ROUTES = ["/privacidade", "/termos"]

/** Mobile app API: Bearer token, no cookie session — each handler authenticates (lib/mobile-api.ts). */
const MOBILE_API_PREFIX = "/api/mobile/"

/** Per user when the token's signature is valid (its handler still checks the user), per IP otherwise. */
async function limitMobileRequest(request: Request) {
  const token = bearerToken(request.headers)
  const claims = token ? await verifyMobileToken(token) : null
  const policy = claims ? await securitySettingsService.getForUser(claims.userId) : await securitySettingsService.get()
  const max = claims ? policy.rateLimitUserPerMinute : policy.rateLimitAnonymousPerMinute
  const window = AUTH_CONFIG.RATE_LIMIT_WINDOW_MS
  const key = claims ? `mobile:user:${claims.userId}` : `mobile:ip:${getClientIp(request.headers)}`
  const limit = await rateLimit(key, window, max)
  if (limit.allowed) return NextResponse.next()
  const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000))
  return NextResponse.json(
    { error: "Muitas requisições. Aguarde um instante." },
    { status: 429, headers: { "Retry-After": String(retryAfter) } }
  )
}

export default auth(async (request) => {
  const { pathname } = request.nextUrl
  if (SELF_AUTHENTICATED_ROUTES.some((route) => pathname.startsWith(route))) return NextResponse.next()
  if (pathname.startsWith(MOBILE_API_PREFIX)) return limitMobileRequest(request)
  if (LEGAL_ROUTES.includes(pathname) || pathname.startsWith("/legal/")) return NextResponse.next()

  const isShare = isShareRoute(pathname)
  const isPublicRoute = isShare || PUBLIC_ROUTES.some((route) => pathname.startsWith(route))
  // Share routes never read the app session — keeping it out of the key means a signed-in teammate
  // previewing a link is limited like any visitor, per IP.
  const session = isShare ? null : request.auth

  // Per user when signed in (users behind the same corporate NAT/proxy no longer share one bucket),
  // per IP otherwise. Signed-in route data has its own, larger bucket: the sidebar alone prefetches
  // several links per screen, which would eat the limit of pages, actions and API calls. Next removes
  // its prefetch headers before the proxy runs, so this goes by what the browser sends on a fetch().
  const userId = session?.user?.id
  const isRouteData =
    request.method === "GET" && !pathname.startsWith("/api/") && request.headers.get("sec-fetch-dest") === "empty"
  const policy = await securitySettingsService.get(session?.user?.organizationId)
  const max = isShare
    ? policy.rateLimitSharePerMinute
    : !userId
      ? policy.rateLimitAnonymousPerMinute
      : isRouteData
        ? policy.rateLimitRouteDataPerMinute
        : policy.rateLimitUserPerMinute
  const window = AUTH_CONFIG.RATE_LIMIT_WINDOW_MS
  const rateKey = isShare
    ? `share:ip:${getClientIp(request.headers)}`
    : userId
      ? `${isRouteData ? "route" : "api"}:user:${userId}`
      : `api:ip:${getClientIp(request.headers)}`
  // Sliding window in Upstash Redis — one counter for all instances (per-process fallback without Redis).
  const limit = await rateLimit(rateKey, window, max)
  if (!limit.allowed) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000))
    return NextResponse.json(
      { error: "Too many requests" },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    )
  }

  if (!session?.user) {
    if (isPublicRoute) {
      return NextResponse.next()
    }
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
    return NextResponse.redirect(new URL("/login", request.url))
  }

  // A user flagged for a forced password reset (admin reset, or self-service "must change
  // password") can only reach /reset-password until they complete it — everything else,
  // including permission-gated routes, redirects there first.
  // The "Esqueci minha senha" pages stay reachable too: the link is another way to set the password.
  if (
    session.user.changePassword &&
    pathname !== "/reset-password" &&
    !pathname.startsWith("/forgot-password") &&
    !pathname.startsWith("/api/auth")
  ) {
    return NextResponse.redirect(new URL("/reset-password", request.url))
  }
  if (!session.user.changePassword && pathname === "/reset-password") {
    return NextResponse.redirect(new URL("/dashboard", request.url))
  }

  // Accounts of more than one organization pick one right after signing in.
  if (session.user.chooseOrganization && !session.user.changePassword && pathname !== "/select-organization" && !isPublicRoute) {
    return NextResponse.redirect(new URL("/select-organization", request.url))
  }

  // Server Actions are posted to whatever URL the browser is on at call time,
  // which can briefly still be a public route during a client-side navigation
  // (e.g. right after login, before the URL bar updates to /dashboard). When
  // that happens we still want to let an already logged-in user through —
  // permission checks below stay scoped to protected routes.
  if (!isPublicRoute) {
    const navItem = findNavItemByPathname(pathname)
    if (navItem?.resource) {
      const permitted = canOpenNavItem(navItem, session.user.permissions || [])
      if (!permitted) {
        if (pathname.startsWith("/api/")) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 })
        }
        return NextResponse.redirect(new URL(getFirstAllowedRoute(session.user.permissions || []), request.url))
      }
    }
  }

  // Security headers are set for every route in next.config.ts `headers()`.
  return NextResponse.next()
})

export const config = {
  // Static files (public/: uploaded logos under /storage and /uploads, svgs, fonts…) skip auth, the
  // DB-backed session refresh and the rate limiter entirely.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|storage/|uploads/|.*\\.(?:svg|png|jpe?g|gif|webp|avif|ico|css|js|map|woff2?|ttf|txt|xml)$).*)",
  ],
}
