// Client-safe contract of /api/rubeus-session. None of this is ever persisted: the page keeps it
// in memory and destroys it when the user leaves (hooks/use-destroy-on-leave.ts).

export interface RubeusAccount {
  name: string
  email: string
}

/** An app client whose CRM link matches an environment the Rubeus account can access. */
export interface RubeusClientAccess {
  clientId: string
  /** Rubeus disables "Acessar" for this environment. */
  blocked: boolean
}

export interface RubeusLoginResponse {
  account: RubeusAccount
  /** Account session, encrypted by the server — the browser can only hand it back. */
  ticket: string
  clients: RubeusClientAccess[]
}

export interface RubeusAccessResponse {
  /** Portal admin `Cookie` string of the accessed client (see `parseCookieString`) — or, for the
   *  integrator, its encrypted session. */
  cookie: string
  ticket: string
}

export type RubeusAccountErrorCode =
  | "invalid_input"
  | "credentials"
  | "two_factor"
  | "rate_limited"
  | "expired"
  | "forbidden"
  | "upstream"

export interface RubeusAccountFailure {
  error: string
  code: RubeusAccountErrorCode
}
