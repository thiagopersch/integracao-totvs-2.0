import { prisma } from "@/lib/prisma"

const messages = { orderBy: { createdAt: "asc" as const }, select: { id: true, authorName: true, userId: true, body: true, createdAt: true } }

type Row = { id: string; title: string; description: string; authorName: string; status: string; createdAt: Date; messages: { id: string; authorName: string; userId: string | null; body: string; createdAt: Date }[] }

/** What both sides read; `userId` never leaves the server. */
export function toRequestView(row: Row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    authorName: row.authorName,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    messages: row.messages.map((m) => ({ id: m.id, authorName: m.authorName, fromTeam: !!m.userId, body: m.body, createdAt: m.createdAt.toISOString() })),
  }
}
export type RequestView = ReturnType<typeof toRequestView>

export const clientRequestService = {
  async listForClient(organizationId: string, clientId: string) {
    const rows = await prisma.clientRequest.findMany({
      where: { organizationId, clientId },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { messages },
    })
    return rows.map(toRequestView)
  },

  async listForTeam(organizationId: string, allowedClientIds: string[]) {
    const rows = await prisma.clientRequest.findMany({
      where: { organizationId, clientId: { in: allowedClientIds } },
      orderBy: { createdAt: "desc" },
      take: 500,
      include: { messages, client: { select: { name: true, color: true } } },
    })
    return rows.map((row) => ({ ...toRequestView(row), client: row.client }))
  },
}
