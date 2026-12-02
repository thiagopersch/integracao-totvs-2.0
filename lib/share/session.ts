import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto";

/** Longest a visitor's cookie lives, whatever the link's own expiry — re-entering through the link renews it. */
export const SHARE_SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000;

export type ShareSessionPayload = {
  /** ClientShareLink.id */
  l: string;
  /** ClientShareLink.tokenVersion at issue time */
  v: number;
  /** Expiry, epoch seconds */
  e: number;
};

let cachedKey: Buffer | null = null;

/** HKDF-derived from AUTH_SECRET so a leaked session cookie secret is not the Auth.js one. */
function signingKey(): Buffer {
  if (cachedKey) return cachedKey;
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) throw new Error("AUTH_SECRET ausente");
  cachedKey = Buffer.from(hkdfSync("sha256", secret, "integracao-totvs:share-link", "session-v1", 32));
  return cachedKey;
}

function sign(body: string): string {
  return createHmac("sha256", signingKey()).update(body).digest("base64url");
}

export function signShareSession(payload: ShareSessionPayload): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body)}`;
}

/** Returns the payload only for an untampered, unexpired cookie; anything else is `null`. */
export function verifyShareSession(value: string | undefined | null, now: Date = new Date()): ShareSessionPayload | null {
  if (!value || value.length > 512) return null;
  const [body, signature, ...rest] = value.split(".");
  if (!body || !signature || rest.length) return null;
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Partial<ShareSessionPayload>;
    if (typeof payload.l !== "string" || typeof payload.v !== "number" || typeof payload.e !== "number") return null;
    if (payload.e * 1000 <= now.getTime()) return null;
    return { l: payload.l, v: payload.v, e: payload.e };
  } catch {
    return null;
  }
}

/** Cookie lifetime: the link's remaining validity, capped at SHARE_SESSION_MAX_AGE_MS. */
export function shareSessionExpiry(linkExpiresAt: Date | null, now: Date = new Date()): Date {
  const cap = now.getTime() + SHARE_SESSION_MAX_AGE_MS;
  return new Date(linkExpiresAt ? Math.min(cap, linkExpiresAt.getTime()) : cap);
}

const secureCookies = () => process.env.NODE_ENV === "production";

/** `__Host-` (Secure, Path=/, no Domain) in production; plain name on http://localhost where browsers refuse Secure cookies. */
export function shareCookieName(publicId: string): string {
  return `${secureCookies() ? "__Host-" : ""}sl_${publicId}`;
}

export function shareCookieOptions(expires: Date) {
  return {
    httpOnly: true,
    secure: secureCookies(),
    sameSite: "lax" as const,
    path: "/",
    expires,
  };
}
