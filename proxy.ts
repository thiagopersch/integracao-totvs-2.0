import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { hasPermission } from "@/lib/permissions";
import { findNavItemByPathname, getFirstAllowedRoute } from "@/lib/nav-items";
import { rateLimit } from "@/lib/rate-limiter";
import { AUTH_CONFIG } from "@/config/auth.config";
import { getClientIp } from "@/lib/client-ip";

const PUBLIC_ROUTES = ["/login", "/forgot-password", "/api/auth"];
/** Machine-to-machine routes that authenticate themselves (QStash signature / CRON_SECRET, see
 *  lib/jobs/verify.ts): no session, no per-IP rate limit (QStash calls from shared IPs). */
const SELF_AUTHENTICATED_ROUTES = ["/api/jobs/", "/api/cron/"];

export default auth(async (request) => {
  const { pathname } = request.nextUrl;
  if (SELF_AUTHENTICATED_ROUTES.some((route) => pathname.startsWith(route))) return NextResponse.next();

  const isPublicRoute = PUBLIC_ROUTES.some((route) => pathname.startsWith(route));
  const session = request.auth;

  // Per user when signed in (users behind the same corporate NAT/proxy no longer share one bucket),
  // per IP otherwise. Signed-in route data has its own, larger bucket: the sidebar alone prefetches
  // several links per screen, which would eat the limit of pages, actions and API calls. Next removes
  // its prefetch headers before the proxy runs, so this goes by what the browser sends on a fetch().
  const userId = session?.user?.id;
  const isRouteData = request.method === "GET" && !pathname.startsWith("/api/") && request.headers.get("sec-fetch-dest") === "empty";
  const { RATE_LIMIT } = AUTH_CONFIG;
  const { window, max } = !userId ? RATE_LIMIT.API : isRouteData ? RATE_LIMIT.API_USER_ROUTE_DATA : RATE_LIMIT.API_USER;
  const rateKey = userId ? `${isRouteData ? "route" : "api"}:user:${userId}` : `api:ip:${getClientIp(request.headers)}`;
  // Sliding window in Upstash Redis — one counter for all instances (per-process fallback without Redis).
  const limit = await rateLimit(rateKey, window, max);
  if (!limit.allowed) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    return NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { "Retry-After": String(retryAfter) } });
  }

  if (!session?.user) {
    if (isPublicRoute) {
      return NextResponse.next();
    }
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/login", request.url));
  }

  // A user flagged for a forced password reset (admin reset, or self-service "must change
  // password") can only reach /reset-password until they complete it — everything else,
  // including permission-gated routes, redirects there first.
  if (session.user.changePassword && pathname !== "/reset-password" && !pathname.startsWith("/api/auth")) {
    return NextResponse.redirect(new URL("/reset-password", request.url));
  }
  if (!session.user.changePassword && pathname === "/reset-password") {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  // Server Actions are posted to whatever URL the browser is on at call time,
  // which can briefly still be a public route during a client-side navigation
  // (e.g. right after login, before the URL bar updates to /dashboard). When
  // that happens we still want to let an already logged-in user through —
  // permission checks below stay scoped to protected routes.
  if (!isPublicRoute) {
    const navItem = findNavItemByPathname(pathname);
    if (navItem?.resource) {
      const permitted = hasPermission(session.user.permissions || [], navItem.resource, navItem.action || "read");
      if (!permitted) {
        if (pathname.startsWith("/api/")) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
        return NextResponse.redirect(new URL(getFirstAllowedRoute(session.user.permissions || []), request.url));
      }
    }
  }

  // Security headers are set for every route in next.config.ts `headers()`.
  return NextResponse.next();
});

export const config = {
  // Static files (public/: uploaded logos under /storage and /uploads, svgs, fonts…) skip auth, the
  // DB-backed session refresh and the rate limiter entirely.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|storage/|uploads/|.*\\.(?:svg|png|jpe?g|gif|webp|avif|ico|css|js|map|woff2?|ttf|txt|xml)$).*)",
  ],
};
