import type { ShareLinkStatus } from "@/lib/share/status"
import type { ShareDocTool } from "@/lib/share/features"

/** Serialized `ShareLinkView` (dates as ISO strings) as the table consumes it. */
export interface ShareLinkRow {
  id: string
  /** Admin only: creator, users the link was released to and users who have its client. */
  users?: { id: string; name: string; owner: boolean }[]
  clientId: string
  client: { id: string; name: string; color: string; image: string | null }
  name: string
  publicId: string
  features: string[]
  config: { tbcIds: string[]; checklistIds: string[]; docTools: ShareDocTool[]; branchIds?: string[] }
  durationPreset: string | null
  expiresAt: string | null
  isActive: boolean
  revokedAt: string | null
  status: ShareLinkStatus
  hasPin: boolean
  lastAccessAt: string | null
  accessCount: number
  createdAt: string
}

export type ClientOption = { id: string; name: string; color: string }
export type TbcOption = { id: string; name: string; clientId: string; checklists: { id: string; name: string }[] }

export const STATUS_COLOR: Record<ShareLinkStatus, string> = {
  ACTIVE: "#22c55e",
  PAUSED: "#f59e0b",
  EXPIRED: "#6b7280",
  REVOKED: "#ef4444",
}

export const OUTCOME_LABEL: Record<string, string> = {
  OK: "Acesso liberado",
  PIN_INVALID: "Código de acesso incorreto",
  PIN_LOCKED: "Bloqueado por tentativas",
}
