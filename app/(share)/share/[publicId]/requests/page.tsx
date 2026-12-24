import { Suspense } from "react"
import { ShareFeatureOff, ShareUnavailable } from "@/components/share/share-unavailable"
import { ShareRequestsView } from "@/components/share/share-requests-view"
import { PageHeader } from "@/components/shared/page-header"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { tryGetShareContext } from "@/lib/share/context"
import { clientRequestService } from "@/services/client-request.service"

async function Requests({ params }: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await params
  const ctx = await tryGetShareContext(publicId)
  if (!ctx) return <ShareUnavailable />
  if (!ctx.features.includes("REQUESTS")) return <ShareFeatureOff />

  return (
    <>
      <PageHeader title="Solicitações" description="Abra um pedido e acompanhe as respostas da equipe." />
      <ShareRequestsView publicId={publicId} requests={await clientRequestService.listForClient(ctx.organizationId, ctx.clientId)} />
    </>
  )
}

export default function ShareRequestsPage({ params }: { params: Promise<{ publicId: string }> }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Requests params={params} />
    </Suspense>
  )
}
