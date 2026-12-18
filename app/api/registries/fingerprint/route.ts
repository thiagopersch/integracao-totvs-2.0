import { NextResponse, type NextRequest } from "next/server";
import { ForbiddenError, requireAnyPermission } from "@/lib/rbac";
import { flushPendingRevalidations, updateTag } from "@/lib/cache-invalidate";
import { changedRegistries, parseFingerprint, tagsForChanged } from "@/lib/registry-fingerprint";
import { registryFingerprintService } from "@/services/registry-fingerprint.service";

/**
 * `GET /api/registries/fingerprint?s=<signature the page rendered with>` → `{ changed: string[] }`.
 * The demand screen calls it in the background: when a registry (clients, analysts, branches, requesters,
 * departments, types, tags) differs from what the page's cache held, its cache tags are expired here so
 * the page's next render reads fresh data; when nothing differs nothing is touched. Only signatures
 * travel — never rows — so the organization-wide figures reveal nothing a user may not see.
 */
export async function GET(request: NextRequest) {
  let ctx;
  try {
    ctx = await requireAnyPermission([["demands", "read"], ["projects", "read"]]);
  } catch (error) {
    const forbidden = error instanceof ForbiddenError;
    return NextResponse.json({ error: forbidden ? error.message : "Não autenticado" }, { status: forbidden ? 403 : 401 });
  }

  const cached = parseFingerprint(request.nextUrl.searchParams.get("s"));
  const current = await registryFingerprintService.current(ctx.organizationId);
  const changed = changedRegistries(cached, current);
  if (changed.length) {
    for (const tag of tagsForChanged(changed)) updateTag(tag);
    // Applied now (not after the response): the browser refreshes the page as soon as it gets this answer.
    await flushPendingRevalidations();
  }
  return NextResponse.json({ changed }, { headers: { "Cache-Control": "private, no-store" } });
}
