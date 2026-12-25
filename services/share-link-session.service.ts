import { securitySettingsService } from "@/services/security-settings.service";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { shareCookieName, shareSessionExpiry, signShareSession } from "@/lib/share/session";
import { getShareLinkStatus } from "@/lib/share/status";
import { hashIp, hashShareToken, isWellFormedShareToken, verifyPin } from "@/lib/share/token";

/** Wrong codes allowed before the link locks the code prompt. */
export const SHARE_PIN_MAX_FAILURES = 5;
/** Visits older than this are dropped the next time the same link is opened. */
const ACCESS_RETENTION_MS = 90 * 24 * 60 * 60_000;

export type ShareExchangeResult =
  | { ok: true; publicId: string; cookie: { name: string; value: string; expires: Date } }
  /** Same answer for unknown, expired, revoked, paused and deleted links — nothing to enumerate. */
  | { ok: false; code: "UNAVAILABLE" }
  | { ok: false; code: "PIN_REQUIRED" | "PIN_INVALID" | "PIN_LOCKED" };

type Visitor = { ip: string; userAgent: string | null };

async function recordAccess(linkId: string, organizationId: string, outcome: string, visitor: Visitor) {
  try {
    await prisma.clientShareLinkAccess.create({
      data: {
        linkId,
        organizationId,
        outcome,
        ipHash: hashIp(visitor.ip, process.env.AUTH_SECRET ?? ""),
        userAgent: visitor.userAgent?.slice(0, 300) ?? null,
      },
    });
  } catch (error) {
    // The access log must never block a visitor.
    logger.error("share-link access log failed", { linkId, error: (error as Error).message });
  }
}

export const shareLinkSessionService = {
  /**
   * Trades the secret token (and the access code, when the link has one) for a signed session cookie.
   * Rate limiting is the caller's job (it needs the request); this decides and records.
   */
  async exchange(input: { token: string; pin?: string }, visitor: Visitor): Promise<ShareExchangeResult> {
    if (!isWellFormedShareToken(input.token)) return { ok: false, code: "UNAVAILABLE" };

    const now = new Date();
    const link = await prisma.clientShareLink.findUnique({
      where: { tokenHash: hashShareToken(input.token) },
      select: {
        id: true,
        organizationId: true,
        publicId: true,
        tokenVersion: true,
        pinHash: true,
        pinFailedCount: true,
        pinLockedUntil: true,
        isActive: true,
        revokedAt: true,
        expiresAt: true,
        deletedAt: true,
        client: { select: { deletedAt: true, status: true } },
      },
    });
    if (!link || link.deletedAt || link.client.deletedAt || !link.client.status || getShareLinkStatus(link, now) !== "ACTIVE") {
      return { ok: false, code: "UNAVAILABLE" };
    }

    if (link.pinHash) {
      if (link.pinLockedUntil && link.pinLockedUntil > now) {
        await recordAccess(link.id, link.organizationId, "PIN_LOCKED", visitor);
        return { ok: false, code: "PIN_LOCKED" };
      }
      if (!input.pin) return { ok: false, code: "PIN_REQUIRED" };

      if (!(await verifyPin(input.pin, link.pinHash))) {
        // Atomic increment so concurrent guesses cannot slip past the limit.
        const { pinFailedCount } = await prisma.clientShareLink.update({
          where: { id: link.id },
          data: { pinFailedCount: { increment: 1 } },
          select: { pinFailedCount: true },
        });
        const locked = pinFailedCount >= SHARE_PIN_MAX_FAILURES;
        if (locked) {
          const { sharePinLockMinutes } = await securitySettingsService.get(link.organizationId);
          await prisma.clientShareLink.update({
            where: { id: link.id },
            data: { pinFailedCount: 0, pinLockedUntil: new Date(now.getTime() + sharePinLockMinutes * 60_000) },
          });
        }
        await recordAccess(link.id, link.organizationId, locked ? "PIN_LOCKED" : "PIN_INVALID", visitor);
        return { ok: false, code: locked ? "PIN_LOCKED" : "PIN_INVALID" };
      }
    }

    await prisma.clientShareLink.update({
      where: { id: link.id },
      data: { lastAccessAt: now, accessCount: { increment: 1 }, pinFailedCount: 0, pinLockedUntil: null },
    });
    await recordAccess(link.id, link.organizationId, "OK", visitor);
    void prisma.clientShareLinkAccess
      .deleteMany({ where: { linkId: link.id, createdAt: { lt: new Date(now.getTime() - ACCESS_RETENTION_MS) } } })
      .catch(() => undefined);

    const expires = shareSessionExpiry(link.expiresAt, now);
    return {
      ok: true,
      publicId: link.publicId,
      cookie: {
        name: shareCookieName(link.publicId),
        value: signShareSession({ l: link.id, v: link.tokenVersion, e: Math.floor(expires.getTime() / 1000) }),
        expires,
      },
    };
  },
};
