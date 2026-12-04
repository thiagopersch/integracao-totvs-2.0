/**
 * Per-user OAuth with Google (authorization code + PKCE). The pending flow travels in an encrypted,
 * httpOnly cookie, so nothing about it is stored on the server.
 */
import { randomBytes } from "node:crypto";
import { CodeChallengeMethod, OAuth2Client } from "google-auth-library";
import { decryptSecret, encryptSecret, isEncrypted } from "@/lib/secret-box";

export const OAUTH_COOKIE = "agenda_oauth";
export const OAUTH_COOKIE_PATH = "/api/agenda/oauth";
export const OAUTH_TTL_SECONDS = 10 * 60;
export const CALLBACK_PATH = "/api/agenda/oauth/callback";

const SCOPE = "https://www.googleapis.com/auth";
export const REQUIRED_SCOPES = [
  `${SCOPE}/calendar.events`,
  `${SCOPE}/calendar.calendarlist.readonly`,
  `${SCOPE}/calendar.events.freebusy`,
];
/** Optional: without it the guest field only suggests the app's own contacts. */
export const DIRECTORY_SCOPE = `${SCOPE}/directory.readonly`;
export const REQUESTED_SCOPES = ["openid", "email", ...REQUIRED_SCOPES, DIRECTORY_SCOPE];

/** From the configured public URL, never from the request's Host header. */
export function redirectUri(): string {
  const base = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!base) throw new Error("NEXT_PUBLIC_APP_URL não configurada");
  return new URL(CALLBACK_PATH, base).toString();
}

export type PendingFlow = { state: string; nonce: string; verifier: string; userId: string; expiresAt: number };

export const sealFlow = (flow: PendingFlow): string => encryptSecret(JSON.stringify(flow));

export function openFlow(value: string | undefined, now = Date.now()): PendingFlow | null {
  // decryptSecret passes plain text through (legacy values): a cookie must really be encrypted.
  if (!value || !isEncrypted(value)) return null;
  try {
    const flow = JSON.parse(decryptSecret(value)) as PendingFlow;
    if (!flow.state || !flow.nonce || !flow.verifier || !flow.userId || !(flow.expiresAt > now)) return null;
    return flow;
  } catch {
    return null;
  }
}

export type OAuthClientConfig = { clientId: string; clientSecret: string };

export const createOAuthClient = ({ clientId, clientSecret }: OAuthClientConfig) =>
  new OAuth2Client({ clientId, clientSecret });

export async function startFlow(config: OAuthClientConfig, userId: string, domainHint?: string) {
  const client = createOAuthClient(config);
  const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
  const flow: PendingFlow = {
    state: randomBytes(24).toString("base64url"),
    nonce: randomBytes(24).toString("base64url"),
    verifier: codeVerifier,
    userId,
    expiresAt: Date.now() + OAUTH_TTL_SECONDS * 1000,
  };
  const url = client.generateAuthUrl({
    redirect_uri: redirectUri(),
    scope: REQUESTED_SCOPES,
    access_type: "offline",
    prompt: "consent",
    state: flow.state,
    nonce: flow.nonce,
    hd: domainHint,
    code_challenge: codeChallenge,
    code_challenge_method: CodeChallengeMethod.S256,
  } as Parameters<OAuth2Client["generateAuthUrl"]>[0]);
  return { url, flow };
}

export type GoogleIdentity = { sub: string; email: string; emailVerified: boolean; hostedDomain?: string; nonce?: string };

export type OAuthResult = { refreshToken?: string; scopes: string[]; identity: GoogleIdentity };

export async function exchangeCode(config: OAuthClientConfig, code: string, verifier: string): Promise<OAuthResult> {
  const client = createOAuthClient(config);
  const { tokens } = await client.getToken({ code, codeVerifier: verifier, redirect_uri: redirectUri() });
  if (!tokens.id_token) throw new Error("O Google não devolveu a identificação da conta");
  const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: config.clientId });
  const payload = ticket.getPayload();
  if (!payload?.sub || !payload.email) throw new Error("O Google não devolveu a identificação da conta");
  return {
    refreshToken: tokens.refresh_token ?? undefined,
    scopes: (tokens.scope ?? "").split(" ").filter(Boolean),
    identity: {
      sub: payload.sub,
      email: payload.email.toLowerCase(),
      emailVerified: !!payload.email_verified,
      hostedDomain: payload.hd?.toLowerCase(),
      nonce: (payload as { nonce?: string }).nonce,
    },
  };
}

export type ConnectError = "dominio" | "escopos" | "token" | "identidade";

/** Why this Google account can't be connected; `null` when it can. */
export function rejectionOf(result: OAuthResult, expected: { nonce: string; allowedDomains: string[] }): ConnectError | null {
  const { identity, scopes, refreshToken } = result;
  if (identity.nonce !== expected.nonce || !identity.emailVerified) return "identidade";
  const domain = identity.email.split("@")[1] ?? "";
  // `hd` only exists on Workspace accounts: a consumer account with a company-looking address fails.
  if (!identity.hostedDomain || !expected.allowedDomains.includes(domain)) return "dominio";
  if (REQUIRED_SCOPES.some((scope) => !scopes.includes(scope))) return "escopos";
  if (!refreshToken) return "token";
  return null;
}

/** Fixed messages: nothing from the query string is ever shown. */
export const CONNECT_ERROR_MESSAGES: Record<string, string> = {
  dominio: "Use sua conta Google da organização (o domínio dessa conta não é permitido).",
  escopos: "Marque todas as permissões de agenda na tela do Google para conectar.",
  token: "O Google não liberou o acesso contínuo. Tente conectar novamente.",
  identidade: "Não foi possível confirmar a conta Google. Tente novamente.",
  estado: "A tentativa de conexão expirou. Comece de novo.",
  recusado: "A conexão foi cancelada ou bloqueada no Google. Se o bloqueio for do administrador do Workspace, peça a liberação do app.",
  configuracao: "A integração com o Google Agenda não está configurada.",
  duplicada: "Essa conta Google já está conectada a outro usuário.",
  falha: "Não foi possível conectar ao Google. Tente novamente.",
};
