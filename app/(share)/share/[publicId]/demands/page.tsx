import { Suspense } from "react"
import { ShareFeatureOff, ShareUnavailable } from "@/components/share/share-unavailable"
import { ShareDemandsView } from "@/components/share/share-demands-view"
import { PageHeader } from "@/components/shared/page-header"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { demandBranchWhere } from "@/lib/branches"
import { prisma } from "@/lib/prisma"
import { tryGetShareContext } from "@/lib/share/context"
import { projectShareDemand } from "@/lib/share/projections"
import { demandIncludeRelations } from "@/services/demand.service"

const MAX_ROWS = 1000

async function Demands({ params }: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await params
  const ctx = await tryGetShareContext(publicId)
  if (!ctx) return <ShareUnavailable />
  if (!ctx.features.includes("DEMANDS")) return <ShareFeatureOff />

  // Scoped to the link's tenant and client only; the internal analyst scope does not apply here.
  const where = { deletedAt: null, organizationId: ctx.organizationId, clientId: ctx.clientId, ...demandBranchWhere(ctx.config.branchIds) }
  const [demands, total] = await Promise.all([
    prisma.demand.findMany({
      where,
      orderBy: [{ date: "desc" }, { createdAt: "asc" }],
      take: MAX_ROWS,
      include: demandIncludeRelations,
    }),
    prisma.demand.count({ where }),
  ])

  return (
    <>
      <PageHeader title="Demandas" description="Demandas registradas para este cliente." />
      <ShareDemandsView rows={demands.map(projectShareDemand)} total={total} />
    </>
  )
}

export default function ShareDemandsPage({ params }: { params: Promise<{ publicId: string }> }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Demands params={params} />
    </Suspense>
  )
}
