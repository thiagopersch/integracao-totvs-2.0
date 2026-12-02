export type ShareLinkStatus = "ACTIVE" | "PAUSED" | "EXPIRED" | "REVOKED";

export const SHARE_STATUS_LABELS: Record<ShareLinkStatus, string> = {
  ACTIVE: "Ativo",
  PAUSED: "Pausado",
  EXPIRED: "Expirado",
  REVOKED: "Revogado",
};

type StatusInput = {
  isActive: boolean;
  revokedAt: Date | string | null;
  expiresAt: Date | string | null;
};

/**
 * The single rule for "can this link be used right now?". Revoked wins over expired, expired over
 * paused. Computed on every read — the stored row never carries an "expired" flag.
 */
export function getShareLinkStatus(link: StatusInput, now: Date = new Date()): ShareLinkStatus {
  if (link.revokedAt) return "REVOKED";
  if (link.expiresAt && new Date(link.expiresAt).getTime() <= now.getTime()) return "EXPIRED";
  if (!link.isActive) return "PAUSED";
  return "ACTIVE";
}
