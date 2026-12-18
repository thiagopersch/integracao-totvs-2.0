/** Serialized `RubeusCredentialView` (dates as ISO strings) as the table consumes it — no password, only `hasPassword`. */
export interface RubeusAccountRow {
  id: string
  /** Admin only: owner + users the account was released to. */
  users?: { id: string; name: string; owner: boolean }[]
  name: string
  email: string
  isActive: boolean
  hasPassword: true
  lastCheckedAt: string | null
  lastError: string | null
  createdAt: string
}
