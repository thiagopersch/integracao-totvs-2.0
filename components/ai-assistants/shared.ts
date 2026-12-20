import type { AiProviderId } from "@/lib/ai/types"

/** Serialized `AiAssistantView` (dates as ISO strings) as the table consumes it — no key, only `hasApiKey`. */
export interface AiAssistantRow {
  id: string
  provider: AiProviderId
  model: string
  isActive: boolean
  priority: number
  /** 1 = principal, 2+ = reservas, null = inactive. */
  position: number | null
  timeoutSeconds: number
  retryAttempts: number
  hasApiKey: true
  lastCheckedAt: string | null
  lastError: string | null
  createdAt: string
}
