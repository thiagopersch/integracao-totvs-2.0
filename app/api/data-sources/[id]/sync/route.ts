import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { authorizeRoute } from "@/lib/api-auth";
import { rateLimit } from "@/lib/rate-limiter";
import { auditService } from "@/services/audit.service";
import { dataSourceSyncService } from "@/services/data-source-sync.service";

// Downloading a page plus up to 19 children, one at a time with a pause between them, takes a while.
// A route handler (not a Server Action, which queues behind other actions) with its own long timeout.
export const maxDuration = 300;

/** Re-downloads one data source's documentation and stores the new snapshot. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { ctx, denied } = await authorizeRoute("data_sources", "update");
  if (denied) return denied;

  const limit = await rateLimit(`data-source-sync:${ctx.userId}`, 60_000, 10);
  if (!limit.allowed) {
    return NextResponse.json({ success: false, error: "Muitas sincronizações em pouco tempo. Aguarde um minuto." }, { status: 429 });
  }

  const { id } = await params;
  const result = await dataSourceSyncService.sync(ctx.organizationId, id);

  await auditService.log({
    action: "SYNC",
    entity: "DataSource",
    entityId: id,
    newData: { success: result.success, pageCount: result.pageCount, ...(result.error ? { error: result.error } : {}) },
    notify: false,
  });
  // Route handler: `updateTag` is Server Action only and throws here.
  for (const tag of ["dataSources", `dataSource-${id}`, "data-source-knowledge"]) revalidateTag(tag, { expire: 0 });

  return NextResponse.json(result, { status: result.success ? 200 : 422 });
}
