/** Scopes asked from each person's Google account. No server imports: the setup guide shows them too. */
const SCOPE = "https://www.googleapis.com/auth"
export const REQUIRED_SCOPES = [
  `${SCOPE}/calendar.events`,
  `${SCOPE}/calendar.calendarlist.readonly`,
  `${SCOPE}/calendar.events.freebusy`,
]
/** Optional: without it the guest field only suggests the app's own contacts. */
export const DIRECTORY_SCOPE = `${SCOPE}/directory.readonly`
export const REQUESTED_SCOPES = ["openid", "email", ...REQUIRED_SCOPES, DIRECTORY_SCOPE]
