import { Suspense } from "react"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { WebhookForm } from "@/components/webhooks/webhook-form"
import { prisma } from "@/lib/prisma"
import { requirePermission } from "@/lib/rbac"

async function Webhooks() {
  const { organizationId } = await requirePermission("webhooks", "manage")
  const hook = await prisma.outboundWebhook.findUnique({ where: { organizationId }, select: { events: true, enabled: true } })
  return <WebhookForm configured={!!hook} events={hook?.events ?? []} enabled={hook?.enabled ?? false} />
}

export default function WebhooksPage() {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Webhooks />
    </Suspense>
  )
}
