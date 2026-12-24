import { NextResponse, type NextRequest } from "next/server"
import { getRequestContext } from "@/lib/tenant"
import { globalSearch } from "@/services/global-search.service"

/** A route and not a Server Action: actions queue behind each other, and this runs while typing. */
export async function GET(request: NextRequest) {
  const ctx = await getRequestContext().catch(() => null)
  if (!ctx) return NextResponse.json({ error: "Não autenticado" }, { status: 401 })
  const term = request.nextUrl.searchParams.get("q")?.trim().slice(0, 100) ?? ""
  if (term.length < 2) return NextResponse.json({ hits: [] })
  return NextResponse.json({ hits: await globalSearch(term, ctx) })
}
