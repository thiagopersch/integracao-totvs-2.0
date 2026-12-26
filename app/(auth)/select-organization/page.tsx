import { Suspense } from "react"
import { redirect } from "next/navigation"
import { connection } from "next/server"
import { auth } from "@/auth"
import { SelectOrganization } from "@/components/auth/select-organization"
import { organizationsOfSession } from "@/queries/organizations"

export default function SelectOrganizationPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <Content />
    </Suspense>
  )
}

async function Content() {
  await connection()
  const session = await auth()
  if (!session?.user) redirect("/login")
  const { options } = await organizationsOfSession(session.user.id, session.user.organizationId)
  if (options.length < 2) redirect("/")
  return <SelectOrganization organizations={options} />
}
