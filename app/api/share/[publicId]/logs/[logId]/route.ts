import type { NextRequest } from "next/server"
import { authorizeShareRequest, shareJson } from "@/lib/share/handler"
import { rubeusLogStoreService } from "@/services/rubeus-log-store.service"

/** One saved log payload for a share link's client (the table rows ship without it — it can be large). */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ publicId: string; logId: string }> }) {
  const { publicId, logId } = await params
  const auth = await authorizeShareRequest(publicId, "LOGS", { bucket: "logs", window: 60_000, max: 120 })
  if (auth.denied) return auth.denied

  const id = Number(logId)
  if (!Number.isSafeInteger(id) || id <= 0) return shareJson({ error: "Not found" }, 404)

  const detail = await (await rubeusLogStoreService.getDetails(auth.ctx.organizationId, auth.ctx.clientId, [id], { share: true }))[0] ?? null
  return shareJson({ detail })
}
