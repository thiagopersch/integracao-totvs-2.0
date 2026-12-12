import { NextResponse } from "next/server"

/** Public: the app checks the server address typed on the login screen against this. */
export function GET() {
  return NextResponse.json(
    { ok: true, service: "integracao-totvs", api: "mobile-v1" },
    { headers: { "Cache-Control": "no-store" } }
  )
}
