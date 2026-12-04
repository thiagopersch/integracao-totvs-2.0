import { NextResponse, type NextRequest } from "next/server";
import { authorizeRoute } from "@/lib/api-auth";
import { logger } from "@/lib/logger";
import { isFakeGoogle } from "@/lib/google-calendar/fake";
import { CALLBACK_PATH, OAUTH_COOKIE, OAUTH_COOKIE_PATH, OAUTH_TTL_SECONDS, sealFlow, startFlow } from "@/lib/google-calendar/oauth";
import { googleCalendarService } from "@/services/google-calendar.service";

/** Starts the user's own Google consent. Reached by a plain link: a full navigation, not a fetch. */
export async function GET(request: NextRequest) {
  const { ctx, denied } = await authorizeRoute("agenda", "read");
  if (denied) return denied;

  const back = (error: string) => NextResponse.redirect(new URL(`/operations/agenda?erro=${error}`, request.nextUrl.origin));
  try {
    const fake = isFakeGoogle();
    const config = fake
      ? { clientId: "fake", clientSecret: "fake", allowedDomains: [] as string[] }
      : await googleCalendarService.getOAuthConfig(ctx.organizationId);
    if (!config) return back("configuracao");

    const hint = config.allowedDomains.length === 1 ? config.allowedDomains[0] : undefined;
    const { url, flow } = await startFlow(config, ctx.userId, hint);
    // The simulated Google "consents" at once, straight back to the callback.
    const target = fake ? new URL(`${CALLBACK_PATH}?code=fake&state=${flow.state}`, request.nextUrl.origin) : url;
    const response = NextResponse.redirect(target);
    response.cookies.set(OAUTH_COOKIE, sealFlow(flow), {
      httpOnly: true,
      // Lax: the cookie must come along on Google's top-level redirect back.
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: OAUTH_COOKIE_PATH,
      maxAge: OAUTH_TTL_SECONDS,
    });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    logger.error("Falha ao iniciar a conexão com o Google", { error: (error as Error).message });
    return back("falha");
  }
}
