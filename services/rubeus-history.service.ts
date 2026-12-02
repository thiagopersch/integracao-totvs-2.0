import type { Prisma, RubeusTool } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"

/** Listing shape — `result` is left out (it can be large); it is loaded per entry when opened. */
const listSelect = {
  id: true,
  tool: true,
  title: true,
  params: true,
  createdAt: true,
  user: { select: { name: true } },
} satisfies Prisma.RubeusGenerationSelect

export type RubeusGenerationListItem = Prisma.RubeusGenerationGetPayload<{ select: typeof listSelect }>

export const rubeusHistoryService = {
  create(data: { organizationId: string; clientId: string; userId: string | null; tool: RubeusTool; title: string; params: Prisma.InputJsonValue; result: Prisma.InputJsonValue }) {
    return prisma.rubeusGeneration.create({ data, select: { id: true } })
  },

  listByClient(clientId: string, organizationId: string) {
    return prisma.rubeusGeneration.findMany({
      where: { clientId, organizationId },
      select: listSelect,
      orderBy: { createdAt: "desc" },
      take: 500,
    })
  },

  /** Share-link listing: only what the table needs (no `params`, no author names, no `result`). */
  listForShare(clientId: string, organizationId: string, tools: RubeusTool[]) {
    return prisma.rubeusGeneration.findMany({
      where: { clientId, organizationId, tool: { in: tools } },
      select: { id: true, tool: true, title: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 200,
    })
  },

  /** One saved generation of THIS client and one of the allowed tools — anything else is `null`. */
  getForShare(id: string, clientId: string, organizationId: string, tools: RubeusTool[]) {
    return prisma.rubeusGeneration.findFirst({
      where: { id, clientId, organizationId, tool: { in: tools } },
      select: { id: true, tool: true, title: true, result: true, createdAt: true },
    })
  },

  get(id: string, organizationId: string) {
    return prisma.rubeusGeneration.findFirst({
      where: { id, organizationId },
      select: { id: true, clientId: true, tool: true, title: true, params: true, result: true, createdAt: true },
    })
  },

  delete(id: string, organizationId: string) {
    return prisma.rubeusGeneration.deleteMany({ where: { id, organizationId } })
  },
}
