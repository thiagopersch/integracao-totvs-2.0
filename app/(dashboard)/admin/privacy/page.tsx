import { Suspense } from "react"
import { PrivacyClient } from "@/components/privacy/privacy-client"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { requirePermission } from "@/lib/rbac"

async function Privacy() {
  await requirePermission("privacy", "manage")
  return <PrivacyClient />
}

export default function PrivacyPage() {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Privacy />
    </Suspense>
  )
}
