import { cache } from "react";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { isShareFeature, parseShareConfig, type ShareFeature, type ShareLinkConfig } from "@/lib/share/features";
import { shareCookieName, verifyShareSession } from "@/lib/share/session";
import { getShareLinkStatus } from "@/lib/share/status";
import { isWellFormedPublicId } from "@/lib/share/token";

/**
 * Who a share-link visitor is. It is NOT a user session: no `auth()`, no permissions, no user id.
 * Everything a public page or handler may touch is derived from this object — the link's client,
 * the modules it turned on and the lists it whitelisted.
 */
export type ShareContext = {
  linkId: string;
  publicId: string;
  linkName: string;
  organizationId: string;
  clientId: string;
  features: ShareFeature[];
  config: ShareLinkConfig;
  /** null = never expires */
  expiresAt: Date | null;
};

/** Every refusal looks the same to the visitor; `reason` is for logs/tests only. */
export class ShareAccessError extends Error {
  constructor(public readonly reason: "unauthenticated" | "unavailable" | "forbidden") {
    super("Link indisponível");
    this.name = "ShareAccessError";
  }
}

/**
 * Resolves the visitor from the signed cookie AND the database, on every request: pausing, revoking,
 * expiring, deleting or rotating the link (tokenVersion) cuts access on the very next call. Never put
 * this behind `"use cache"`.
 */
export const getShareContext = cache(async function getShareContext(publicId: string): Promise<ShareContext> {
  if (!isWellFormedPublicId(publicId)) throw new ShareAccessError("unavailable");

  const cookieStore = await cookies();
  const session = verifyShareSession(cookieStore.get(shareCookieName(publicId))?.value);
  if (!session) throw new ShareAccessError("unauthenticated");

  const link = await prisma.clientShareLink.findUnique({
    where: { publicId },
    select: {
      id: true,
      name: true,
      organizationId: true,
      clientId: true,
      features: true,
      config: true,
      tokenVersion: true,
      isActive: true,
      revokedAt: true,
      expiresAt: true,
      deletedAt: true,
      client: { select: { deletedAt: true, status: true } },
    },
  });

  if (!link || link.id !== session.l || link.tokenVersion !== session.v) throw new ShareAccessError("unavailable");
  if (link.deletedAt || link.client.deletedAt || !link.client.status) throw new ShareAccessError("unavailable");
  if (getShareLinkStatus(link) !== "ACTIVE") throw new ShareAccessError("unavailable");

  return {
    linkId: link.id,
    publicId,
    linkName: link.name,
    organizationId: link.organizationId,
    clientId: link.clientId,
    features: link.features.filter(isShareFeature),
    config: parseShareConfig(link.config),
    expiresAt: link.expiresAt,
  };
});

export function requireShareFeature(ctx: ShareContext, feature: ShareFeature): void {
  if (!ctx.features.includes(feature)) throw new ShareAccessError("forbidden");
}

/** Page-side variant: `null` means "show the unavailable screen" (any ShareAccessError); real failures still throw. */
export async function tryGetShareContext(publicId: string): Promise<ShareContext | null> {
  try {
    return await getShareContext(publicId);
  } catch (error) {
    if (error instanceof ShareAccessError) return null;
    throw error;
  }
}
