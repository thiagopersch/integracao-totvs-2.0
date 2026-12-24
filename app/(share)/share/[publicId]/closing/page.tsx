import { Suspense } from "react"
import { connection } from "next/server"
import { ShareFeatureOff, ShareUnavailable } from "@/components/share/share-unavailable"
import { ShareClosingView, type ShareClosingMonth } from "@/components/share/share-closing-view"
import { PageHeader } from "@/components/shared/page-header"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { closedPeriods } from "@/lib/closing-periods"
import { prisma } from "@/lib/prisma"
import { tryGetShareContext } from "@/lib/share/context"
import { contractClosingService } from "@/services/contract-closing.service"

async function Closing({ params }: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await params
  const ctx = await tryGetShareContext(publicId)
  if (!ctx) return <ShareUnavailable />
  if (!ctx.features.includes("CLOSING")) return <ShareFeatureOff />
  await connection()

  const periods = closedPeriods(3)
  const decisions = await prisma.clientClosingDecision.findMany({
    where: { organizationId: ctx.organizationId, clientId: ctx.clientId, period: { in: periods.map((p) => p.period) } },
    orderBy: { createdAt: "desc" },
  })
  // A link limited to some filiais doesn't list the client's demands (the closing doesn't split them).
  const listDemands = !ctx.config.branchIds?.length

  const months: ShareClosingMonth[] = []
  for (const month of periods) {
    const [row] = await contractClosingService.build(ctx.organizationId, month, [ctx.clientId])
    if (!row) continue
    const decision = decisions.find((d) => d.period === month.period)
    // Allow-list: no monetary values and no analyst names leave through the link.
    months.push({
      period: month.period,
      availableHours: row.availableHours,
      usedHours: row.usedHours,
      excessHours: row.excessHours,
      demands: listDemands ? row.demands.map(({ date, name, minutes, status }) => ({ date, name, minutes, status })) : [],
      decision: decision ? { approved: decision.approved, authorName: decision.authorName, note: decision.note, createdAt: decision.createdAt.toISOString() } : null,
    })
  }

  return (
    <>
      <PageHeader title="Fechamento de horas" description="Confira as horas dos últimos meses e aprove ou conteste." />
      <ShareClosingView publicId={publicId} months={months} />
    </>
  )
}

export default function ShareClosingPage({ params }: { params: Promise<{ publicId: string }> }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Closing params={params} />
    </Suspense>
  )
}
