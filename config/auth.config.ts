import { SECURITY_NUMBER_FIELDS } from "@/lib/security-policy"

/** Fixed, technical values. Everything an administrator may want to change (session duration, login
 *  and request limits, password rules) lives in lib/security-policy.ts and is edited at
 *  /admin/settings?tab=security. */
export const AUTH_CONFIG = {
  /** Cookie lifetime: the longest idle time an admin can choose. The effective one is checked on every
   *  request against the security policy (auth.ts). */
  SESSION_COOKIE_MAX_AGE: SECURITY_NUMBER_FIELDS.sessionIdleHours.max * 60 * 60,
  /** Longest a session goes without re-reading role/permissions/client access (and its revocation
   *  state) from the DB; changes to the user's access are picked up on the next request. */
  SESSION_REFRESH_INTERVAL_MS: 60 * 1000,
  /** Window of the per-minute request limits; also the default of rateLimit(). */
  RATE_LIMIT_WINDOW_MS: 60 * 1000,
} as const
