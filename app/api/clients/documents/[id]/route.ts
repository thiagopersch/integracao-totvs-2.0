import { NextResponse } from "next/server"
import { authorizeRoute } from "@/lib/api-auth"
import { requireClientDashboard } from "@/lib/client-dashboard-guard"
import { prisma } from "@/lib/prisma"
import { readPrivateFile } from "@/lib/private-file"

/** Always a download (never rendered in the app's origin). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { denied } = await authorizeRoute("clients", "read")
  if (denied) return denied
  const { id } = await params
  const document = await prisma.clientDocument.findFirst({ where: { id, deletedAt: null } })
  try {
    if (!document) throw new Error("not found")
    // Organization, client scope and dashboard grant.
    await requireClientDashboard(document.clientId)
    const body = await readPrivateFile(document.url)
    return new NextResponse(body, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(document.name)}`,
        "Cache-Control": "private, no-store",
      },
    })
  } catch {
    return NextResponse.json({ error: "Documento não encontrado" }, { status: 404 })
  }
}
