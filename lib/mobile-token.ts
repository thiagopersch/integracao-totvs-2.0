import { createHash } from "node:crypto"
import { SignJWT, jwtVerify } from "jose"

/**
 * Bearer tokens of the mobile app (app/api/mobile). Self-contained (jose only, no DB) so proxy.ts can
 * verify them to rate limit per user. A valid signature is not enough to use the API: every request
 * also re-reads the user (lib/mobile-auth.ts) — deactivated/deleted users and tokens issued before a
 * password change are refused, like the web session.
 */

const ISSUER = "integracao-totvs"
const AUDIENCE = "mobile-app"
/** Sliding: the app renews it (POST /api/mobile/v1/auth/refresh) when it opens. Default only — the
 *  admin sets it in the security policy (lib/mobile-session-token.ts). */
export const MOBILE_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30

export type MobileTokenClaims = {
  userId: string
  /** Sign-in time (ms): kept across renewals, so a later password change revokes the token. */
  authAt: number
  expiresAt: number
}

let cachedKey: Uint8Array | null = null

/** Derived from AUTH_SECRET with its own label: a mobile token can never be read as a web session. */
function signingKey(): Uint8Array {
  if (cachedKey) return cachedKey
  const secret = process.env.AUTH_SECRET
  if (!secret) throw new Error("AUTH_SECRET não configurado")
  cachedKey = new Uint8Array(createHash("sha256").update(`mobile-api:v1:${secret}`).digest())
  return cachedKey
}

export async function signMobileToken(
  userId: string,
  authAt: number = Date.now(),
  ttlSeconds: number = MOBILE_TOKEN_TTL_SECONDS
) {
  const expiresAt = Date.now() + ttlSeconds * 1000
  const token = await new SignJWT({ authAt })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(Math.floor(expiresAt / 1000))
    .sign(signingKey())
  return { token, expiresAt }
}

export async function verifyMobileToken(token: string): Promise<MobileTokenClaims | null> {
  try {
    const { payload } = await jwtVerify(token, signingKey(), {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ["HS256"],
    })
    if (typeof payload.sub !== "string" || typeof payload.authAt !== "number" || typeof payload.exp !== "number")
      return null
    return { userId: payload.sub, authAt: payload.authAt, expiresAt: payload.exp * 1000 }
  } catch {
    return null
  }
}

/** The token of an `Authorization: Bearer …` header, or null. */
export function bearerToken(headers: Headers): string | null {
  const value = headers.get("authorization")
  if (!value) return null
  const match = /^Bearer\s+(\S+)$/i.exec(value.trim())
  return match ? match[1] : null
}
