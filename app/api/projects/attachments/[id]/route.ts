import { NextResponse } from "next/server"
import { authorizeRoute } from "@/lib/api-auth"
import { prisma } from "@/lib/prisma"
import { readPrivateFile } from "@/lib/private-file"
import { projectTaskService } from "@/services/project-task.service"

/** Always a download (never rendered in the app's origin). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { ctx, denied } = await authorizeRoute("project_tasks", "read")
  if (denied) return denied
  const { id } = await params
  try {
    const attachment = await prisma.projectTaskAttachment.findFirstOrThrow({ where: { id, deletedAt: null } })
    const task = await prisma.projectTask.findFirstOrThrow({ where: { id: attachment.taskId }, select: { projectId: true } })
    await projectTaskService.assertTask(attachment.taskId, task.projectId, ctx)
    const body = await readPrivateFile(attachment.url)
    return new NextResponse(body, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(attachment.name)}`,
        "Cache-Control": "private, no-store",
      },
    })
  } catch {
    return NextResponse.json({ error: "Anexo não encontrado" }, { status: 404 })
  }
}
