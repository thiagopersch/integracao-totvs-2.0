import type { RubeusAccountErrorCode } from "@/lib/rubeus-account/types"

/**
 * Failure of one step of the Rubeus login chain. The message is shown to the user and logged, so
 * it must never carry a credential, cookie, token or URL — and the underlying HTTP error (whose
 * config holds the request body and headers) is deliberately not attached as `cause`.
 */
export class RubeusAccountError extends Error {
  readonly code: string | undefined

  constructor(
    readonly kind: RubeusAccountErrorCode,
    message: string,
    readonly details: { step?: string; status?: number; networkCode?: string } = {}
  ) {
    super(message)
    this.name = "RubeusAccountError"
    // `code` is what `classifyError` reads (ECONNREFUSED, ETIMEDOUT…).
    this.code = details.networkCode
  }
}
