export const AUTH_CONFIG = {
  SESSION_MAX_AGE: 60 * 60 * 24 * 7,
  /** Longest a session goes without re-reading role/permissions/client access (and its revocation
   *  state) from the DB; changes to the user's access are picked up on the next request. */
  SESSION_REFRESH_INTERVAL_MS: 60 * 1000,
  RATE_LIMIT: {
    LOGIN: { window: 15 * 60 * 1000, max: 10 },
    /** Per target account, whatever the source IP — caps password guessing against one user. */
    LOGIN_PER_ACCOUNT: { window: 15 * 60 * 1000, max: 20 },
    CHANGE_PASSWORD: { window: 15 * 60 * 1000, max: 5 },
    /** Anonymous requests, per IP (also the default of rateLimit()). */
    API: { window: 60 * 1000, max: 100 },
    /** Signed-in requests, per user: a screen costs a few requests (page, actions, notifications). */
    API_USER: { window: 60 * 1000, max: 300 },
    /** Signed-in route data (client navigations and link prefetches), counted apart from API_USER. */
    API_USER_ROUTE_DATA: { window: 60 * 1000, max: 600 },
    /** Share-link visitors (no account), per IP: a page is a few requests, the checklist loads in batches. */
    SHARE: { window: 60 * 1000, max: 240 },
  },
  BCRYPT_SALT_ROUNDS: 12,
} as const;
