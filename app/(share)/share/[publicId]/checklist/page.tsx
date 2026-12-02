import { Suspense } from "react"
import { ShareFeatureOff, ShareUnavailable } from "@/components/share/share-unavailable"
import { ShareChecklistView, type ShareChecklistTbc } from "@/components/share/share-checklist-view"
import { TbcChecklistSkeleton } from "@/components/tbc-checklist/tbc-checklist-skeleton"
import { prisma } from "@/lib/prisma"
import { tryGetShareContext } from "@/lib/share/context"
import { tbcChecklistService } from "@/services/tbc-checklist.service"

async function Checklist({ params }: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await params
  const ctx = await tryGetShareContext(publicId)
  if (!ctx) return <ShareUnavailable />
  if (!ctx.features.includes("CHECKLIST")) return <ShareFeatureOff />

  // Only TBCs of THIS client that the link whitelisted; never the TBC's user, password or address.
  const tbcRows = ctx.config.tbcIds.length
    ? await prisma.tbc.findMany({
        where: { id: { in: ctx.config.tbcIds }, organizationId: ctx.organizationId, clientId: ctx.clientId, deletedAt: null, status: true },
        select: { id: true, name: true, client: { select: { name: true } } },
        orderBy: { name: "asc" },
      })
    : []

  const tbcs: ShareChecklistTbc[] = await Promise.all(
    tbcRows.map(async (tbc) => {
      const checklists = await tbcChecklistService.listByTbc(tbc.id, ctx.organizationId, [ctx.clientId])
      return {
        id: tbc.id,
        name: tbc.name,
        clientName: tbc.client.name,
        checklists: ctx.config.checklistIds.length ? checklists.filter((c) => ctx.config.checklistIds.includes(c.id)) : checklists,
      }
    })
  )

  const codes = [...new Set(tbcs.flatMap((t) => t.checklists.flatMap((c) => c.dataservers.map((d) => d.dataserverCode))))]
  const dataservers = codes.length
    ? await prisma.dataserver.findMany({ where: { organizationId: ctx.organizationId, deletedAt: null, code: { in: codes } } })
    : []

  if (!tbcs.some((t) => t.checklists.length)) {
    return <ShareUnavailable description="Nenhum checklist está disponível neste link." />
  }
  return <ShareChecklistView publicId={publicId} tbcs={tbcs} dataservers={dataservers} />
}

export default function ShareChecklistPage({ params }: { params: Promise<{ publicId: string }> }) {
  return (
    <Suspense fallback={<TbcChecklistSkeleton />}>
      <Checklist params={params} />
    </Suspense>
  )
}
