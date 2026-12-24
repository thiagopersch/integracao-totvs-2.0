import { NextResponse } from "next/server"
import { authorizeRoute } from "@/lib/api-auth"
import { prisma } from "@/lib/prisma"
import { readPrivateFile } from "@/lib/private-file"
import { assertDemandVisible } from "@/services/demand-access.service"

/** Always a download (never rendered in the app's origin). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { ctx, denied } = await authorizeRoute("demands", "read")
  if (denied) return denied
  const { id } = await params
  const attachment = await prisma.attachment.findFirst({ where: { id, deletedAt: null } })
  try {
    if (!attachment) throw new Error("not found")
    await assertDemandVisible(attachment.demandId, ctx)
    const body = await readPrivateFile(attachment.url)
    return new NextResponse(body, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(attachment.originalName)}`,
        "Cache-Control": "private, no-store",
      },
    })
  } catch {
    return NextResponse.json({ error: "Anexo não encontrado" }, { status: 404 })
  }
}
