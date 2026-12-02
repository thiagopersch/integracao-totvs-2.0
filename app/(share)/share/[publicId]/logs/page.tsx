import { Suspense } from "react"
import { ShareFeatureOff, ShareUnavailable } from "@/components/share/share-unavailable"
import { ShareLogsView } from "@/components/share/share-logs-view"
import { PageHeader } from "@/components/shared/page-header"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { prisma } from "@/lib/prisma"
import { tryGetShareContext } from "@/lib/share/context"
import { rubeusLogStoreService } from "@/services/rubeus-log-store.service"

const MAX_ROWS = 2000

async function Logs({ params }: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await params
  const ctx = await tryGetShareContext(publicId)
  if (!ctx) return <ShareUnavailable />
  if (!ctx.features.includes("LOGS")) return <ShareFeatureOff />

  const [rows, categories, total] = await Promise.all([
    rubeusLogStoreService.listRows(ctx.organizationId, ctx.clientId, MAX_ROWS),
    rubeusLogStoreService.categories(ctx.organizationId, ctx.clientId),
    prisma.rubeusLog.count({ where: { organizationId: ctx.organizationId, clientId: ctx.clientId } }),
  ])

  return (
    <>
      <PageHeader title="Análise de logs" description="Logs do Inscrições e matrículas já analisados e salvos para este cliente." />
      <ShareLogsView publicId={publicId} rows={rows} categories={categories} total={total} />
    </>
  )
}

export default function ShareLogsPage({ params }: { params: Promise<{ publicId: string }> }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Logs params={params} />
    </Suspense>
  )
}
