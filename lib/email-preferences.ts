export type EmailPreference = { muted: string[]; digest: boolean }

export const NO_EMAIL_PREFERENCE: EmailPreference = { muted: [], digest: false }

/** Stored per user in user_preferences; anything unexpected behaves as "send everything now". */
export function readEmailPreference(value: unknown): EmailPreference {
  const v = (value ?? {}) as Partial<EmailPreference>
  return {
    muted: Array.isArray(v.muted) ? v.muted.filter((m): m is string => typeof m === "string") : [],
    digest: v.digest === true,
  }
}

export function digestText(items: { title: string; body: string }[]) {
  return items.map((item) => `• ${item.title}\n${item.body}`).join("\n\n")
}
