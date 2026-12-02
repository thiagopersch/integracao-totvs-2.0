/** Serialized `RubeusCredentialView` (dates as ISO strings) as the table consumes it — no password, only `hasPassword`. */
export interface RubeusAccountRow {
  id: string
  name: string
  email: string
  isActive: boolean
  hasPassword: true
  lastCheckedAt: string | null
  lastError: string | null
  createdAt: string
}
