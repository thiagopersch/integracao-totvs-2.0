import { Suspense } from "react"
import { notFound, redirect } from "next/navigation"
import { getUserRecordAccess } from "@/actions/admin/record-access"
import { UserRecordAccessPage } from "@/components/users/user-record-access-page"
import { FormSkeleton } from "@/components/shared/skeletons"
import { getRequestContext } from "@/lib/tenant"

export default function UserRecordsPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<FormSkeleton className="m-6" />}>
      <UserRecordsContent params={params} />
    </Suspense>
  )
}

async function UserRecordsContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await getRequestContext()
  // Releasing records is an admin tool (the action checks it again).
  if (ctx.role !== "ADMIN") redirect("/admin/users")

  const result = await getUserRecordAccess(id)
  if (!result.success) notFound()

  return <UserRecordAccessPage key={id} userId={id} userName={result.user.name} data={result.data} />
}
