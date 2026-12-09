import { revalidateTag } from "next/cache"
import { authorizeRoute } from "@/lib/api-auth"
import { hasPermission } from "@/lib/permissions"
import { tableLinkImportStepSchema } from "@/schemas/totvs-table-links.schema"
import { auditService } from "@/services/audit.service"
import { totvsTableLinksService } from "@/services/totvs-table-links.service"

/**
 * Table-relationships import, in steps — the browser parses the file and sends JSON, so a multi-MB
 * spreadsheet never hits the 4.5 MB request-body limit of serverless functions:
 *   1. `{ step: "start", mode, fileName, total }`  → `{ startedAt }` (database clock)
 *   2. `{ step: "batch", rows }` (≤ 10k rows each)  → `{ inserted, updated }`
 *   3. `{ step: "finish", mode, startedAt, ... }`  → `{ removed, total }` — "replace" deletes here the
 *      rows the import did not write, so a failure in step 2 leaves the old content intact.
 */
export async function POST(request: Request) {
  const { ctx, denied } = await authorizeRoute("totvs_table_links", "create")
  if (denied) return denied

  const body = await request.json().catch(() => null)
  const parsed = tableLinkImportStepSchema.safeParse(body)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return Response.json(
      { error: issue ? `Dados inválidos (${issue.path.join(".") || "corpo"}): ${issue.message}` : "Dados inválidos" },
      { status: 400 }
    )
  }
  const input = parsed.data
  const canDelete = hasPermission(ctx.permissions, "totvs_table_links", "delete")

  try {
    if (input.step === "start") {
      if (input.mode === "replace" && !canDelete)
        return Response.json({ error: "Substituir os relacionamentos exige permissão de exclusão" }, { status: 403 })
      const startedAt = await totvsTableLinksService.now()
      return Response.json({ startedAt: startedAt.toISOString() })
    }

    if (input.step === "batch") {
      return Response.json(await totvsTableLinksService.upsertBatch(input.rows))
    }

    if (input.mode === "replace" && !canDelete)
      return Response.json({ error: "Substituir os relacionamentos exige permissão de exclusão" }, { status: 403 })
    const removed =
      input.mode === "replace" ? await totvsTableLinksService.finalizeReplace(new Date(input.startedAt)) : 0
    const total = await totvsTableLinksService.count()
    await auditService.log({
      action: "IMPORT",
      entity: "TotvsTableLink",
      entityId: input.fileName.slice(0, 200),
      organizationId: ctx.organizationId,
      userId: ctx.userId,
      newData: {
        mode: input.mode,
        read: input.read,
        skipped: input.skipped,
        inserted: input.inserted,
        updated: input.updated,
        removed,
        total,
      },
      notify: false,
    })
    // Route Handler: updateTag is Server-Action-only; expire now so the list sees it.
    revalidateTag("totvs-table-links", { expire: 0 })
    return Response.json({ removed, total })
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 })
  }
}
