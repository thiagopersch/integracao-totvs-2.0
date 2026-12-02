import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limiter";
import { ShareAccessError, getShareContext, requireShareFeature, type ShareContext } from "@/lib/share/context";
import type { ShareFeature } from "@/lib/share/features";

type Limit = { bucket: string; window: number; max: number };

export type ShareAuthResult = { ctx: ShareContext; denied: null } | { ctx: null; denied: NextResponse };

const NO_STORE = { "Cache-Control": "no-store" } as const;

/**
 * Guard for the /api/share/* route handlers — the share-link counterpart of `authorizeRoute`. It
 * resolves the visitor from the signed cookie + the database (never `auth()`), checks the module is
 * turned on for the link and applies a per-LINK rate limit (the proxy only limits per IP).
 * 401 = no/invalid/expired session, 403 = module off, 429 = too many requests.
 */
export async function authorizeShareRequest(publicId: string, feature: ShareFeature, limit: Limit): Promise<ShareAuthResult> {
  let ctx: ShareContext;
  try {
    ctx = await getShareContext(publicId);
    requireShareFeature(ctx, feature);
  } catch (error) {
    if (error instanceof ShareAccessError) {
      const status = error.reason === "forbidden" ? 403 : 401;
      return { ctx: null, denied: NextResponse.json({ error: status === 403 ? "Forbidden" : "Unauthorized" }, { status, headers: NO_STORE }) };
    }
    throw error;
  }

  const result = await rateLimit(`share-api:${ctx.linkId}:${limit.bucket}`, limit.window, limit.max);
  if (!result.allowed) {
    const retryAfter = Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000));
    return {
      ctx: null,
      denied: NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { ...NO_STORE, "Retry-After": String(retryAfter) } }),
    };
  }
  return { ctx, denied: null };
}

export const shareJson = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });
