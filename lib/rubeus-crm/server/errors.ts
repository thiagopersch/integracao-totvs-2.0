export type CrmErrorKind = "config" | "credentials" | "rate_limited" | "upstream" | "session" | "invalid"

/** Message is safe for the user and for logs: it never quotes a token, cookie or search term. */
export class CrmError extends Error {
  constructor(
    readonly kind: CrmErrorKind,
    message: string,
    readonly status?: number
  ) {
    super(message)
    this.name = "CrmError"
  }
}
