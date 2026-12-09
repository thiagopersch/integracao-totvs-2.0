import { Suspense } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import { LegalPage } from "../../legal-page"

export default function Page({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <Content params={params} />
    </Suspense>
  )
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  return <LegalPage slug={(await params).slug} />
}
