import { requirePermission } from "@/lib/rbac"
import { runLogSearch } from "@/lib/rubeus-logs/server/search"

/** The search of "Análise de logs". A route rather than a Server Action so the page can cancel it. */
export async function POST(request: Request) {
  let ctx: { organizationId: string; userId: string }
  try {
    ctx = await requirePermission("ps_log_analysis", "execute")
  } catch {
    return Response.json({ success: false, error: "Sem permissão" }, { status: 403 })
  }

  const input = await request.json().catch(() => undefined)
  const result = await runLogSearch(ctx, input, request.signal)
  // Streamed: a long list passes the 4.5 MB a buffered response may have on Vercel.
  return new Response(new Blob([JSON.stringify(result)]).stream(), {
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  })
}
