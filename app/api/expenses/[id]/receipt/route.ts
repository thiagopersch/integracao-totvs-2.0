import { NextResponse } from "next/server"
import { authorizeRoute } from "@/lib/api-auth"
import { prisma } from "@/lib/prisma"
import { readPrivateFile } from "@/lib/private-file"

/** Always a download (never rendered in the app's origin). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { ctx, denied } = await authorizeRoute("expenses", "read")
  if (denied) return denied
  const { id } = await params
  const expense = await prisma.expense.findFirst({
    where: { id, organizationId: ctx.organizationId, deletedAt: null, OR: [{ clientId: null }, { clientId: { in: ctx.allowedClientIds } }] },
    select: { receiptUrl: true, receiptName: true },
  })
  try {
    if (!expense?.receiptUrl) throw new Error("not found")
    const body = await readPrivateFile(expense.receiptUrl)
    return new NextResponse(body, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(expense.receiptName ?? "comprovante")}`,
        "Cache-Control": "private, no-store",
      },
    })
  } catch {
    return NextResponse.json({ error: "Comprovante não encontrado" }, { status: 404 })
  }
}
