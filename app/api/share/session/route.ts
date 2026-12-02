import { NextResponse, type NextRequest } from "next/server";
import { getClientIp } from "@/lib/client-ip";
import { rateLimit } from "@/lib/rate-limiter";
import { shareCookieName, shareCookieOptions } from "@/lib/share/session";
import { hashShareToken, isWellFormedPublicId } from "@/lib/share/token";
import { shareExchangeSchema } from "@/schemas/share-link.schema";
import { shareLinkSessionService } from "@/services/share-link-session.service";

/**
 * Public entry of a share link: trades the secret token (read from the URL fragment by the /s page,
 * so it never reached the server before this POST) for a signed session cookie. Nothing here uses
 * `auth()` — a visitor is not a user.
 */

const NO_STORE = { "Cache-Control": "no-store" } as const;
const ENTRY_PER_IP = { window: 60_000, max: 20 } as const;
/** Per token (whatever the IP): caps access-code guessing spread over many addresses. */
const ENTRY_PER_TOKEN = { window: 60_000, max: 10 } as const;

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

/** The page and this handler share an origin; a cross-site form/fetch cannot sign a visitor into a link of its choosing. */
function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  return !origin || origin === request.nextUrl.origin;
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return json({ ok: false, code: "UNAVAILABLE" }, 403);

  const ip = getClientIp(request.headers);
  const byIp = await rateLimit(`share-entry:ip:${ip}`, ENTRY_PER_IP.window, ENTRY_PER_IP.max);
  if (!byIp.allowed) return json({ ok: false, code: "RATE_LIMITED" }, 429);

  const parsed = shareExchangeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ ok: false, code: "UNAVAILABLE" }, 404);

  const byToken = await rateLimit(
    `share-entry:token:${hashShareToken(parsed.data.token).slice(0, 24)}`,
    ENTRY_PER_TOKEN.window,
    ENTRY_PER_TOKEN.max
  );
  if (!byToken.allowed) return json({ ok: false, code: "RATE_LIMITED" }, 429);

  const result = await shareLinkSessionService.exchange(parsed.data, {
    ip,
    userAgent: request.headers.get("user-agent"),
  });

  if (!result.ok) {
    const status = result.code === "UNAVAILABLE" ? 404 : result.code === "PIN_LOCKED" ? 423 : 401;
    return json({ ok: false, code: result.code }, status);
  }

  const response = json({ ok: true, redirect: `/share/${result.publicId}` });
  response.cookies.set(result.cookie.name, result.cookie.value, shareCookieOptions(result.cookie.expires));
  return response;
}

/** "Sair": drops this visitor's cookie for one link. */
export async function DELETE(request: NextRequest) {
  if (!sameOrigin(request)) return json({ ok: false }, 403);
  const body = (await request.json().catch(() => null)) as { publicId?: unknown } | null;
  if (!isWellFormedPublicId(body?.publicId)) return json({ ok: false }, 400);
  const response = json({ ok: true });
  response.cookies.set(shareCookieName(body.publicId), "", { ...shareCookieOptions(new Date(0)), maxAge: 0 });
  return response;
}
