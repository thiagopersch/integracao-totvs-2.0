import { NextResponse, type NextRequest } from "next/server";
import { authorizeRoute } from "@/lib/api-auth";
import { logger } from "@/lib/logger";
import { isFakeGoogle } from "@/lib/google-calendar/fake";
import {
  OAUTH_COOKIE,
  OAUTH_COOKIE_PATH,
  REQUESTED_SCOPES,
  createOAuthClient,
  exchangeCode,
  openFlow,
  rejectionOf,
  type OAuthResult,
} from "@/lib/google-calendar/oauth";
import { GoogleCalendarError } from "@/lib/google-calendar/types";
import { auditService } from "@/services/audit.service";
import { googleCalendarService } from "@/services/google-calendar.service";

export async function GET(request: NextRequest) {
  const { ctx, denied } = await authorizeRoute("agenda", "read");
  if (denied) return denied;

  // Fixed internal destinations only; nothing from the query string is echoed back.
  const done = (query: string) => {
    const response = NextResponse.redirect(new URL(`/operations/agenda?${query}`, request.nextUrl.origin));
    response.cookies.set(OAUTH_COOKIE, "", { path: OAUTH_COOKIE_PATH, maxAge: 0 });
    response.headers.set("Cache-Control", "no-store");
    return response;
  };

  const params = request.nextUrl.searchParams;
  const flow = openFlow(request.cookies.get(OAUTH_COOKIE)?.value);
  if (!flow || flow.userId !== ctx.userId || params.get("state") !== flow.state) return done("erro=estado");
  const code = params.get("code");
  if (!code) return done("erro=recusado");

  try {
    let result: OAuthResult;
    let allowedDomains: string[];
    let revoke: (() => Promise<unknown>) | undefined;

    if (isFakeGoogle()) {
      const domain = ctx.email.split("@")[1] ?? "exemplo.test";
      allowedDomains = [domain];
      result = {
        refreshToken: "fake-refresh-token",
        scopes: REQUESTED_SCOPES,
        identity: {
          sub: `fake-${ctx.userId}`,
          email: ctx.email.toLowerCase(),
          emailVerified: true,
          hostedDomain: domain,
          nonce: flow.nonce,
        },
      };
    } else {
      const config = await googleCalendarService.getOAuthConfig(ctx.organizationId);
      if (!config) return done("erro=configuracao");
      allowedDomains = config.allowedDomains;
      result = await exchangeCode(config, code, flow.verifier);
      const token = result.refreshToken;
      if (token) revoke = () => createOAuthClient(config).revokeToken(token);
    }

    const rejection = rejectionOf(result, { nonce: flow.nonce, allowedDomains });
    if (rejection) {
      // A grant we will not keep is given back.
      await revoke?.().catch(() => undefined);
      return done(`erro=${rejection}`);
    }

    await googleCalendarService.saveConnection(ctx.userId, ctx.organizationId, result);
    await auditService.log({
      action: "CONNECT",
      entity: "GoogleCalendarConnection",
      entityId: ctx.userId,
      organizationId: ctx.organizationId,
      userId: ctx.userId,
      notify: false,
    });
    return done("conectado=1");
  } catch (error) {
    if (error instanceof GoogleCalendarError && error.code === "CONFLICT") return done("erro=duplicada");
    logger.error("Falha no retorno do Google", { error: (error as Error).message });
    return done("erro=falha");
  }
}
